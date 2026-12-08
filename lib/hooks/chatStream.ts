import { ApiError } from "@/lib/hooks/fetcher";
import type { Language } from "@/lib/constants";
import type { ChatEvent } from "@/lib/services/chat.service";

/**
 * Sends one chat message and reads the reply as it streams in.
 * The server sends one JSON object per line ("NDJSON"); a line can arrive
 * in two network pieces, so the last, unfinished line is kept in `buffer`
 * until the rest of it comes.
 */
export async function streamChat(
  body: { message: string; language: Language },
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as ChatEvent);
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as ChatEvent);
}
