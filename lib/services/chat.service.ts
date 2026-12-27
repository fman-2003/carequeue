import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import ChatSession, {
  CHAT_DAILY_LIMIT,
  CHAT_DAILY_TOKENS,
  CHAT_HISTORY_LIMIT,
  CHAT_REF_LIMIT,
  chatSessionTtl,
  forgetChats,
} from "@/lib/models/ChatSession";
import Clinic from "@/lib/models/Clinic";
import User from "@/lib/models/User";
import { anthropic, Anthropic, CHAT_MODEL, thinkingOff } from "@/lib/ai/anthropic";
import { RefBook } from "@/lib/ai/agent/refs";
import { buildActions, type ChatAction } from "@/lib/ai/agent/actions";
import { apiToolsFor, runTool } from "@/lib/ai/agent/registry";
import { contextBlock, systemRules } from "@/lib/ai/agent/prompt";
import { isTunjiEnabled } from "@/lib/ai/agent/killSwitch";
import { alertDoctors, emergencyText, findEmergency } from "@/lib/ai/agent/emergency";
import type { AgentUser } from "@/lib/ai/agent/tool";
import { AppError } from "@/lib/security/errors";
import { lagosToday } from "@/lib/utils/time";
import { ROLES, type Language, type UserRole } from "@/lib/constants";
import { createMarkerFilter } from "./chat/markers";

/** Tool rounds in one message. After this the model must answer with what it has. */
export const MAX_TOOL_ROUNDS = 5;
const MAX_REPLY_TOKENS = 1000;

/** What the browser receives, one JSON object per line. */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "done"; actions: ChatAction[] }
  | { type: "error"; message: string };

/** Who is asking, from the session token. Checked again against the database. */
export type Viewer = { userId: string; role: string; clinicId?: string };

export type ChatTurn = {
  sessionId: mongoose.Types.ObjectId;
  user: AgentUser;
  message: string;
  /** The small per-user prompt block (contextBlock). */
  context: string;
  /** Set when fixed rules found a possible emergency in a patient's message: the language of the help text. */
  emergency: Language | null;
  clinic: { name: string; phone?: string | null } | null;
  history: Anthropic.MessageParam[];
  refs: RefBook;
};

type UserRow = {
  _id: mongoose.Types.ObjectId;
  name: string;
  role: UserRole;
  clinicId?: mongoose.Types.ObjectId | null;
  preferredDoctorId?: mongoose.Types.ObjectId | null;
  aiConsentAt?: Date | null;
};

/**
 * Everything that can fail before the reply starts: the kill switch, the
 * user (read fresh, so a changed role or clinic is seen at once), and the
 * daily caps. Errors here become normal JSON error responses; errors after
 * this point arrive inside the stream.
 */
export async function prepareChatTurn(viewer: Viewer, input: { message: string; language: Language }): Promise<ChatTurn> {
  // Found before anything can refuse the message, so the fixed emergency help is shown even then.
  const emergency = viewer.role === "patient" ? findEmergency(input.message) : null;
  const refuse = (message: string, status: number) =>
    new AppError(emergency ? `${emergencyText(emergency, null, false)}${message}` : message, status);

  if (!(await isTunjiEnabled())) {
    throw refuse("Tunji is switched off for now. Everything else in CareQueue still works.", 503);
  }
  await connectDB();

  const found = await User.findById(viewer.userId)
    .select("name role clinicId preferredDoctorId aiConsentAt")
    .lean<UserRow>();
  if (!found) throw new AppError("Account not found.", 404);
  // The token's role must still be the account's role.
  if (found.role !== viewer.role || !ROLES.includes(found.role)) throw new AppError("Please sign in again.", 401);

  const clinicId = found.clinicId ? String(found.clinicId) : null;
  const clinic = clinicId ? await Clinic.findById(clinicId).select("name phone").lean<{ name: string; phone?: string | null }>() : null;
  const user: AgentUser = {
    userId: String(found._id),
    role: found.role,
    clinicId,
    name: found.name,
    preferredDoctorId: found.preferredDoctorId ? String(found.preferredDoctorId) : null,
    aiConsent: Boolean(found.aiConsentAt),
  };

  const userId = found._id;
  const day = lagosToday();

  // One chat per user per Lagos day. Two first messages at the same
  // moment can both try to insert; the loser's duplicate-key error is harmless.
  await ChatSession.updateOne(
    { userId, day },
    { $setOnInsert: { role: user.role, clinicId: found.clinicId ?? null, language: input.language } },
    { upsert: true },
  ).catch((err) => {
    if (err?.code !== 11000) throw err;
  });

  // Both daily caps in one atomic step: a request over either matches nothing.
  const session = await ChatSession.findOneAndUpdate(
    {
      userId,
      day,
      turns: { $lt: CHAT_DAILY_LIMIT },
      $expr: { $lt: [{ $add: ["$usage.inputTokens", "$usage.outputTokens", "$usage.cacheWriteTokens"] }, CHAT_DAILY_TOKENS] },
    },
    { $inc: { turns: 1 }, $set: { expiresAt: chatSessionTtl(), language: input.language } },
    { returnDocument: "after" },
  ).lean();
  if (!session) {
    throw refuse(`You have reached today's limit for Tunji (${CHAT_DAILY_LIMIT} messages). Please try again tomorrow.`, 429);
  }

  let history: Anthropic.MessageParam[] = session.messages.map(({ role, content }) => ({ role, content }));
  let refs = session.refs ?? [];
  // A new clinic or role means the old chat was about other people: start fresh.
  if (String(session.clinicId ?? "") !== String(clinicId ?? "") || session.role !== user.role) {
    history = [];
    refs = [];
    await ChatSession.updateOne(
      { _id: session._id },
      { $set: { messages: [], refs: [], role: user.role, clinicId: found.clinicId ?? null } },
    );
  }

  return {
    sessionId: session._id,
    user,
    message: input.message,
    context: contextBlock({
      role: user.role,
      firstName: found.name.split(" ")[0],
      clinicName: clinic?.name ?? null,
      clinicPhone: clinic?.phone ?? null,
      language: input.language,
      emergencyShown: Boolean(emergency),
    }),
    emergency,
    clinic,
    history,
    refs: new RefBook(refs, session.refSeq ?? 0),
  };
}

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

/**
 * Streams the reply. This is an async generator: a function that hands
 * back its results one at a time (`yield`) while it is still working, so
 * text reaches the user as it is written.
 *
 * The tool loop: the model either answers, or asks for tools. The server
 * runs the tools (each one checks role, input and access, see
 * registry.ts), sends the results back, and asks again. After
 * MAX_TOOL_ROUNDS rounds the model must answer with no more tools.
 *
 * Prompt order, for caching: [tools] [fixed rules for the role] [user
 * context] [conversation]. The rules have their own cache point and the
 * top-level `cache_control` caches the conversation so far.
 */
export async function* streamChatReply(turn: ChatTurn, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
  const filter = createMarkerFilter();
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const tools = apiToolsFor(turn.user.role);
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: systemRules(turn.user.role), cache_control: { type: "ephemeral" } },
    { type: "text", text: turn.context },
  ];
  const messages: Anthropic.MessageParam[] = [...turn.history, { role: "user", content: turn.message }];
  let shown = "";
  let stream: ReturnType<Anthropic["messages"]["stream"]> | null = null;

  const show = (text: string) => {
    shown += text;
    return { type: "text", text } as const;
  };

  try {
    // Fixed emergency help first, before the model says anything, and an alert to the patient's doctor.
    if (turn.emergency) {
      const told = await alertDoctors(turn.user, turn.sessionId).catch((err) => {
        console.error("[tunji] emergency alert failed", err instanceof Error ? err.name : "unknown");
        return false;
      });
      yield show(emergencyText(turn.emergency, turn.clinic, told));
    }

    for (let round = 0; ; round++) {
      const lastRound = round >= MAX_TOOL_ROUNDS;
      stream = anthropic().messages.stream(
        {
          model: CHAT_MODEL,
          max_tokens: MAX_REPLY_TOKENS,
          // Short replies need no thinking; this keeps them fast and cheap.
          thinking: thinkingOff(CHAT_MODEL),
          output_config: { effort: "low" },
          cache_control: { type: "ephemeral" },
          system,
          tools,
          // On the last round the tools stay listed (same cached prefix) but cannot be called.
          tool_choice: { type: lastRound ? "none" : "auto" },
          messages: [...messages],
          // An opaque id (no name or contact details) that helps the provider spot abuse.
          metadata: { user_id: turn.user.userId },
        },
        { signal },
      );

      let firstPiece = true;
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          // Text from an earlier round ("Let me check.") and this one go on separate lines.
          const piece = firstPiece && shown.trim() && !shown.endsWith("\n") ? `\n${event.delta.text}` : event.delta.text;
          firstPiece = false;
          const text = filter.push(piece);
          if (text) yield show(text);
        }
      }

      const final: Anthropic.Message = await stream.finalMessage();
      addUsage(usage, final.usage);
      if (final.stop_reason === "refusal") {
        await saveTurn(turn, null, usage);
        yield { type: "error", message: "Sorry, I can't help with that. Please ask me something else." };
        return;
      }

      const calls = final.content.filter((b: Anthropic.ContentBlock): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      // Anything but a clean tool request ends the loop. A tool call cut off at
      // max_tokens is never run.
      if (final.stop_reason !== "tool_use" || !calls.length || lastRound) break;

      messages.push({ role: "assistant", content: final.content });
      const results = await Promise.all(calls.map((call) => runTool(call, { user: turn.user, refs: turn.refs })));
      messages.push({ role: "user", content: results });
    }

    const rest = filter.end();
    if (rest) yield show(rest);

    await saveTurn(turn, shown, usage);
    yield { type: "done", actions: await buildActions(filter.ids, turn.refs, turn.user) };
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) return; // the user closed the chat
    console.error("[chat]", err instanceof Error ? err.name : "unknown");
    await saveTurn(turn, null, usage).catch(() => {});
    yield { type: "error", message: "Tunji is not available right now. Please try again in a moment." };
  } finally {
    // Stops the paid request if the browser went away mid-reply.
    if (stream && !stream.ended) stream.abort();
  }
}

function addUsage(total: Usage, usage: Anthropic.Usage) {
  total.input += usage.input_tokens;
  total.output += usage.output_tokens;
  total.cacheRead += usage.cache_read_input_tokens ?? 0;
  total.cacheWrite += usage.cache_creation_input_tokens ?? 0;
}

/**
 * Keeps the last messages (text only: tool results are never stored, so
 * records are always read fresh), the new refs, and the tokens, so the
 * daily cap and the real cost can be measured. `reply` null: only usage.
 */
async function saveTurn(turn: ChatTurn, reply: string | null, usage: Usage) {
  const now = new Date();
  await ChatSession.updateOne(
    { _id: turn.sessionId },
    {
      $push: {
        ...(reply !== null && {
          messages: {
            $each: [
              { role: "user", content: turn.message, createdAt: now },
              { role: "assistant", content: reply.trim().slice(0, 8000) || "…", createdAt: now },
            ],
            $slice: -CHAT_HISTORY_LIMIT,
          },
        }),
        refs: { $each: turn.refs.added, $slice: -CHAT_REF_LIMIT },
      },
      $max: { refSeq: turn.refs.lastSeq },
      $inc: {
        "usage.inputTokens": usage.input,
        "usage.outputTokens": usage.output,
        "usage.cacheReadTokens": usage.cacheRead,
        "usage.cacheWriteTokens": usage.cacheWrite,
      },
    },
  );
}

/** "New chat": forgets today's messages and refs. The daily counts stay. */
export async function clearChat(viewer: Viewer) {
  await connectDB();
  await forgetChats(viewer.userId);
}
