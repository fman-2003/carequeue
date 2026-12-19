import "server-only";

import { AppError } from "@/lib/security/errors";
import type { AudioKind } from "@/lib/security/fileValidation";

/**
 * Spitch: a Nigerian speech API, used here to turn Yoruba voice notes into
 * text (Whisper's Yoruba is weak). English voice notes stay on Groq Whisper.
 * The assistant never speaks: replies are text only.
 * REST reference: https://spitch.app/docs (fields checked against the
 * official SDK, github.com/spi-tch/spitch-python).
 */
const BASE_URL = "https://api.spitch.app/v1";
const TIMEOUT_MS = 20_000;

async function spitch(path: string, body: FormData): Promise<Response> {
  const apiKey = process.env.SPITCH_API_KEY;
  if (!apiKey) {
    console.error("[spitch] SPITCH_API_KEY is not configured");
    throw new AppError("Yoruba voice notes are not available right now", 503);
  }

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      // fetch sets the multipart Content-Type (with its boundary) itself.
      headers: { Authorization: `Bearer ${apiKey}` },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error(`[spitch] ${path} returned ${response.status}: ${detail}`);
      throw new AppError(
        response.status === 429 ? "The voice service is busy. Please try again shortly." : "The voice service failed. Please try again.",
        response.status === 429 ? 503 : 502,
      );
    }
    return response;
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error(`[spitch] ${path} request failed`, err);
    throw new AppError("The voice service failed. Please try again.", 502);
  }
}

/** One Yoruba voice clip to text. The audio is never stored. */
export async function transcribeYoruba(buffer: Buffer, kind: AudioKind): Promise<string> {
  const form = new FormData();
  form.append("content", new Blob([new Uint8Array(buffer)], { type: kind.mime }), `voice.${kind.extension}`);
  form.append("language", "yo");
  const data = (await (await spitch("/transcriptions", form)).json()) as { text?: unknown };
  return typeof data.text === "string" ? data.text.trim() : "";
}
