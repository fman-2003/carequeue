import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { chatSchema } from "@/lib/validations/chat.schema";
import { clearChat, prepareChatTurn, streamChatReply } from "@/lib/services/chat.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";

// A reply takes a few seconds; this is the ceiling, not the usual time.
export const maxDuration = 60;

/**
 * POST /api/chat  { message, language }
 * Streams the reply as newline-delimited JSON: {"type":"text","text":"..."}
 * pieces, then one {"type":"done","suggestions":[...]} (or "error").
 */
export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "chat", RATE_LIMITS.chat, payload.userId);
  if (limited) return limited;

  let turn;
  try {
    const parsed = chatSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join(", ") }, { status: 400 });
    }
    turn = await prepareChatTurn(payload, parsed.data);
  } catch (err) {
    return handleServiceError("chat POST", err, 500);
  }

  // The client going away aborts req.signal, which stops the paid request.
  const events = streamChatReply(turn, req.signal);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
    },
    async cancel() {
      await events.return(undefined);
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** DELETE /api/chat: "New chat". Today's message count is kept. */
export async function DELETE(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    await clearChat(payload);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleServiceError("chat DELETE", err, 500);
  }
}
