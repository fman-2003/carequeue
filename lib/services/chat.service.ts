import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import ChatSession, {
  CHAT_DAILY_LIMIT,
  CHAT_HISTORY_LIMIT,
  chatSessionTtl,
  type IChatContext,
  type ISlotRef,
} from "@/lib/models/ChatSession";
import User from "@/lib/models/User";
import DoctorRequest from "@/lib/models/DoctorRequest";
import { anthropic, Anthropic, CHAT_MODEL, thinkingOff } from "@/lib/ai/anthropic";
import { AppError } from "@/lib/security/errors";
import { lagosToday } from "@/lib/utils/time";
import type { Language } from "@/lib/constants";
import { buildChatContext, contextKey } from "./chat/context";
import { createMarkerFilter } from "./chat/markers";
import { CHAT_RULES } from "./chat/prompt";

/** How long a slot list is reused before it is read again. */
const CONTEXT_MAX_AGE_MS = 10 * 60 * 1000;
const MAX_REPLY_TOKENS = 800;
const MAX_SUGGESTIONS = 3;

export type ChatSuggestion = { doctorId: string; doctorName: string; date: string; timeSlot: string };

/** What the browser receives, one JSON object per line. */
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "done"; suggestions: ChatSuggestion[] }
  | { type: "error"; message: string };

type Viewer = { userId: string; role: string };
type Message = { role: "user" | "assistant"; content: string };

export type ChatTurn = {
  sessionId: mongoose.Types.ObjectId;
  userId: string;
  message: string;
  context: IChatContext;
  history: Message[];
};

/**
 * Everything that can fail before the reply starts: checks, the daily cap,
 * and the patient context (rebuilt when it is old or the patient's clinic,
 * preferred doctor or language changed). Errors here become normal JSON
 * error responses; errors after this point arrive inside the stream.
 */
export async function prepareChatTurn(viewer: Viewer, input: { message: string; language: Language }): Promise<ChatTurn> {
  if (viewer.role !== "patient") throw new AppError("The booking assistant is for patients.", 403);
  await connectDB();

  const [found, waiting] = await Promise.all([
    User.findOne({ _id: viewer.userId, role: "patient" })
      .select("name clinicId preferredDoctorId")
      .lean<{ _id: mongoose.Types.ObjectId; name: string; clinicId?: mongoose.Types.ObjectId; preferredDoctorId?: mongoose.Types.ObjectId }>(),
    // A waiting doctor request pauses booking, so the slot list changes with it.
    DoctorRequest.exists({ patientId: viewer.userId, status: "pending", expiresAt: { $gt: new Date() } }),
  ]);
  if (!found) throw new AppError("Account not found.", 404);
  const patient = { ...found, requestPending: Boolean(waiting) };
  if (!patient.clinicId) throw new AppError("Choose your clinic in Settings first, then I can find slots for you.", 403);

  const userId = patient._id;
  const day = lagosToday();

  // One chat per patient per Lagos day. Two first messages at the same
  // moment can both try to insert; the loser's duplicate-key error is harmless.
  await ChatSession.updateOne(
    { userId, day },
    { $setOnInsert: { clinicId: patient.clinicId, language: input.language } },
    { upsert: true },
  ).catch((err) => {
    if (err?.code !== 11000) throw err;
  });

  // The daily cap, counted in one atomic step: a request over the limit matches nothing.
  const session = await ChatSession.findOneAndUpdate(
    { userId, day, turns: { $lt: CHAT_DAILY_LIMIT } },
    { $inc: { turns: 1 }, $set: { expiresAt: chatSessionTtl() } },
    { returnDocument: "after" },
  ).lean();
  if (!session) {
    throw new AppError(`You have sent today's ${CHAT_DAILY_LIMIT} messages. Please book on the Book page, or chat again tomorrow.`, 429);
  }

  let context = session.slotSnapshot;
  let history: Message[] = session.messages.map(({ role, content }) => ({ role, content }));
  const stale = !context || Date.now() - new Date(context.builtAt).getTime() > CONTEXT_MAX_AGE_MS;

  if (stale || context?.key !== contextKey(patient, input.language)) {
    context = await buildChatContext(patient, input.language);
    // After a clinic change the old chat was about another clinic's doctors.
    const movedClinic = String(session.clinicId) !== String(patient.clinicId);
    if (movedClinic) history = [];
    await ChatSession.updateOne(
      { _id: session._id },
      {
        $set: {
          slotSnapshot: context,
          clinicId: patient.clinicId,
          language: input.language,
          ...(movedClinic && { messages: [] }),
        },
      },
    );
  }

  return { sessionId: session._id, userId: String(userId), message: input.message, context: context!, history };
}

/**
 * Streams the reply. This is an async generator: a function that hands
 * back its results one at a time (`yield`) while it is still working, so
 * text reaches the patient as Claude writes it.
 *
 * Prompt order, for caching: [fixed rules] [this patient's context]
 * [conversation]. The first two have their own cache points and the
 * top-level `cache_control` caches the conversation so far, so a second
 * message only pays full price for the new text.
 */
export async function* streamChatReply(turn: ChatTurn, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
  const filter = createMarkerFilter();
  let shown = "";
  let stream: ReturnType<Anthropic["messages"]["stream"]> | null = null;

  try {
    stream = anthropic().messages.stream(
      {
        model: CHAT_MODEL,
        max_tokens: MAX_REPLY_TOKENS,
        // A short booking reply needs no thinking; this keeps it fast and cheap.
        thinking: thinkingOff(CHAT_MODEL),
        output_config: { effort: "low" },
        cache_control: { type: "ephemeral" },
        system: [
          { type: "text", text: CHAT_RULES, cache_control: { type: "ephemeral" } },
          { type: "text", text: turn.context.text, cache_control: { type: "ephemeral" } },
        ],
        messages: [...turn.history, { role: "user", content: turn.message }],
        // An opaque id (no name or contact details) that helps Anthropic spot abuse.
        metadata: { user_id: turn.userId },
      },
      { signal },
    );

    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        const text = filter.push(event.delta.text);
        if (text) {
          shown += text;
          yield { type: "text", text };
        }
      }
    }
    const rest = filter.end();
    if (rest) {
      shown += rest;
      yield { type: "text", text: rest };
    }

    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      yield { type: "error", message: "I can only help with booking appointments. Please ask me about a day or a doctor." };
      return;
    }

    await saveTurn(turn, shown, final.usage);
    yield { type: "done", suggestions: await toSuggestions(filter.ids, turn.context.slots) };
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) return; // the patient closed the chat
    console.error("[chat]", err);
    yield { type: "error", message: "The assistant is not available right now. Please try again, or book on the Book page." };
  } finally {
    // Stops the paid request if the browser went away mid-reply.
    if (stream && !stream.ended) stream.abort();
  }
}

/** The ids the model wrote, turned into bookable slots. Unknown ids are dropped. */
async function toSuggestions(ids: string[], slots: ISlotRef[]): Promise<ChatSuggestion[]> {
  const picked = ids
    .map((id) => slots.find((slot) => slot.id === id))
    .filter((slot): slot is ISlotRef => slot !== undefined)
    .slice(0, MAX_SUGGESTIONS);
  if (!picked.length) return [];

  const doctors = await User.find({ _id: { $in: picked.map((s) => s.doctorId) } })
    .select("name")
    .lean<{ _id: mongoose.Types.ObjectId; name: string }[]>();
  const names = new Map(doctors.map((d) => [String(d._id), d.name]));

  return picked.map((slot) => ({
    doctorId: String(slot.doctorId),
    doctorName: names.get(String(slot.doctorId)) ?? "Doctor",
    date: slot.date,
    timeSlot: slot.timeSlot,
  }));
}

/** Keeps the last messages and adds up the tokens, so real cost can be measured. */
async function saveTurn(turn: ChatTurn, reply: string, usage: Anthropic.Usage) {
  const now = new Date();
  await ChatSession.updateOne(
    { _id: turn.sessionId },
    {
      $push: {
        messages: {
          $each: [
            { role: "user", content: turn.message, createdAt: now },
            { role: "assistant", content: reply.trim().slice(0, 8000) || "…", createdAt: now },
          ],
          $slice: -CHAT_HISTORY_LIMIT,
        },
      },
      $inc: {
        "usage.inputTokens": usage.input_tokens,
        "usage.outputTokens": usage.output_tokens,
        "usage.cacheReadTokens": usage.cache_read_input_tokens ?? 0,
        "usage.cacheWriteTokens": usage.cache_creation_input_tokens ?? 0,
      },
    },
  );
}

/** "New chat": forgets today's messages. The daily count stays. */
export async function clearChat(viewer: Viewer) {
  await connectDB();
  await ChatSession.updateOne({ userId: viewer.userId, day: lagosToday() }, { $set: { messages: [] } });
}

/**
 * The latest reply in today's chat. It is the only text /api/voice/speak
 * reads aloud, so that route cannot be used to voice any text a caller sends.
 */
export async function lastChatReply(viewer: Viewer): Promise<string> {
  await connectDB();
  const session = await ChatSession.findOne({ userId: viewer.userId, day: lagosToday() })
    .select({ messages: { $slice: -1 } })
    .lean();
  const last = session?.messages[0];
  if (last?.role !== "assistant") throw new AppError("There is no reply to read yet.", 404);
  return last.content;
}
