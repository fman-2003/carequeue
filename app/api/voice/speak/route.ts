import { NextRequest } from "next/server";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { lastChatReply } from "@/lib/services/chat.service";
import { speakYoruba } from "@/lib/services/spitch.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError } from "@/lib/security/errors";

/** Spoken audio is paid by the second; longer replies are cut here. */
const MAX_SPOKEN_CHARS = 800;

/**
 * POST /api/voice/speak
 * Reads the patient's latest chat reply aloud in Yoruba (mp3). English
 * replies are spoken by the browser instead. No text is taken from the
 * request: the reply comes from the server-side chat history.
 */
export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "voice-speak", RATE_LIMITS.voice, payload.userId);
  if (limited) return limited;

  try {
    const reply = await lastChatReply(payload);
    const audio = await speakYoruba(reply.slice(0, MAX_SPOKEN_CHARS));
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    return handleServiceError("voice/speak POST", err, 500);
  }
}
