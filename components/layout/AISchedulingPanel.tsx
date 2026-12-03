"use client";

import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { MessageCircle, RotateCcw, SendHorizontal, Square, Volume2, X } from "lucide-react";
import { useSession } from "@/components/layout/SessionProvider";
import VoiceControls from "@/components/voice/VoiceControls";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useTextToSpeech } from "@/lib/hooks/useTextToSpeech";
import { logVoiceTiming } from "@/lib/utils/voiceMetrics";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { streamChat } from "@/lib/hooks/chatStream";
import { CHAT_TEXT } from "@/lib/i18n/chat";
import { cn } from "@/lib/utils";
import type { Language } from "@/lib/constants";
import type { ChatSuggestion } from "@/lib/services/chat.service";

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  lang: Language;
  /** A reply from the model (kept in the server history), not a local notice. */
  fromServer?: boolean;
  /** Its Yoruba audio is cached, so a replay is free. */
  hasAudio?: boolean;
};

// Fixed into the build. Voice is hidden unless this is "true".
const VOICE_ENABLED = process.env.NEXT_PUBLIC_VOICE_ENABLED === "true";
const GREETING_ID = 0;
const DRAFT_ID = -1;

/**
 * The patient's booking assistant, in a side sheet opened from the top bar.
 * Replies stream in from /api/chat; the conversation is kept on the server,
 * so this only holds what is on screen. Suggested slots book in one tap.
 * Voice: the mic types what you say; replies can be read aloud, and each
 * Yoruba reply's audio is kept so a replay does not pay for it again.
 */
export default function AISchedulingPanel() {
  const { id: userId, clinicId } = useSession();
  const { mutate: refresh } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState<string | null>(null); // the reply as it streams in
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<ChatSuggestion[]>([]);
  const [booking, setBooking] = useState<string | null>(null);
  const [chosenLanguage, setChosenLanguage] = useState<Language | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);

  const nextId = useRef(GREETING_ID + 1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Yoruba reply audio by message id (object URLs). */
  const audioCache = useRef(new Map<number, string>());
  // The text voice put in the box, so we can tell if the patient changed it.
  const expectedTranscriptRef = useRef<string | null>(null);

  // Same key as other pages, so SWR shares one request.
  const { data: me } = useSWR<{ user?: { preferredLanguage?: Language } }>("/api/users/me", fetcher);
  const language: Language = chosenLanguage ?? me?.user?.preferredLanguage ?? "en";
  const t = CHAT_TEXT[language];
  const tts = useTextToSpeech();
  const { cancel: stopSpeaking } = tts;
  const playing = tts.speaking ? playingId : null;

  // The assistant goes quiet when the sheet closes.
  useEffect(() => {
    if (!open) stopSpeaking();
  }, [open, stopSpeaking]);

  // Leaving the dashboard stops a reply that is still streaming and frees the audio.
  useEffect(() => {
    const cache = audioCache.current;
    return () => {
      abortRef.current?.abort();
      cache.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, draft, loading, suggestions, open]);

  const add = (m: Omit<Message, "id">) => {
    const id = nextId.current++;
    setMessages((prev) => [...prev, { ...m, id }]);
  };
  const say = (content: string) => add({ role: "assistant", content, lang: language });

  function chooseLanguage(next: Language) {
    setChosenLanguage(next);
    // Saved as the patient's preference; the chat works even if this fails.
    api("/api/users/profile", { method: "PATCH", body: JSON.stringify({ preferredLanguage: next }) }).catch(() => {});
  }

  /** Reads a message aloud. English: the browser. Yoruba: cached audio, else the server (latest reply only). */
  async function playMessage(m: Message, force: boolean) {
    setPlayingId(m.id);
    if (m.lang === "en") return tts.speak(m.content, force);
    const cached = audioCache.current.get(m.id);
    if (cached) return tts.playAudio(cached);
    const url = await tts.speakLastReply(force);
    if (!url) return;
    audioCache.current.set(m.id, url);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, hasAudio: true } : x)));
  }

  async function sendMessage(text: string) {
    const userMessage = text.trim();
    if (!userMessage || loading) return;

    if (VOICE_ENABLED) {
      stopSpeaking(); // a new question silences the old answer
      tts.unlock(); // lets later replies speak on iPhone/Safari
    }

    // Was this text spoken? If so, did the patient change it before sending?
    const transcript = expectedTranscriptRef.current;
    expectedTranscriptRef.current = null;
    const fromVoice = transcript !== null;
    if (fromVoice) logVoiceTiming("transcript-check", null, { edited: userMessage !== transcript });
    const startedAt = performance.now();

    setSuggestions([]);
    add({ role: "user", content: userMessage, lang: language });

    // A UI hint only: the server checks the clinic itself.
    if (!clinicId) return say(t.noClinic);

    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let reply = "";
    let problem: string | null = null;

    try {
      await streamChat(
        { message: userMessage, language },
        (event) => {
          if (event.type === "text") {
            reply += event.text;
            setDraft(reply);
          } else if (event.type === "done") {
            setSuggestions(event.suggestions);
          } else {
            problem = event.message;
          }
        },
        controller.signal,
      );
      if (VOICE_ENABLED) logVoiceTiming("chat", performance.now() - startedAt, { ok: !problem, fromVoice });
    } catch (err) {
      if (controller.signal.aborted) return;
      problem = err instanceof ApiError ? err.message : t.failed;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setDraft(null);
      setLoading(false);
    }

    const finished = reply.trim();
    const answer: Message | null = finished ? { id: nextId.current++, role: "assistant", content: finished, lang: language, fromServer: true } : null;
    const notice: Message | null = problem ? { id: nextId.current++, role: "assistant", content: problem, lang: language } : null;
    setMessages((prev) => [...prev, ...(answer ? [answer] : []), ...(notice ? [notice] : [])]);
    // Spoken only when the speaker is on (the hook checks). On a failed
    // turn the server's "last reply" is an older one, so stay quiet.
    if (VOICE_ENABLED && answer && !problem) void playMessage(answer, false);
  }

  function handleSend() {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    void sendMessage(text);
  }

  async function book(s: ChatSuggestion) {
    if (VOICE_ENABLED) stopSpeaking();
    setBooking(`${s.doctorId}|${s.date}|${s.timeSlot}`);
    setSuggestions([]);
    try {
      await api("/api/appointments", {
        method: "POST",
        body: JSON.stringify({ patientId: userId, doctorId: s.doctorId, clinicId, date: s.date, timeSlot: s.timeSlot }),
      });
      say(t.booked(s.doctorName, s.date, s.timeSlot.slice(0, 5)));
      // Lists and the overview on screen pick up the new booking.
      void refresh((key) => typeof key === "string" && (key.startsWith("/api/appointments") || key.startsWith("/api/analytics")));
    } catch (err) {
      say(t.bookFailed(err instanceof ApiError ? err.message : t.failed));
    } finally {
      setBooking(null);
    }
  }

  function clearChat() {
    abortRef.current?.abort();
    stopSpeaking();
    audioCache.current.forEach((url) => URL.revokeObjectURL(url));
    audioCache.current.clear();
    setMessages([]);
    setDraft(null);
    setSuggestions([]);
    setInput("");
    api("/api/chat", { method: "DELETE" }).catch(() => {});
  }

  const lastServerReply = [...messages].reverse().find((m) => m.fromServer)?.id;
  const canReplay = (m: Message) =>
    VOICE_ENABLED &&
    m.role === "assistant" &&
    m.id !== DRAFT_ID &&
    (m.lang === "en" ? tts.supported : m.hasAudio || m.id === lastServerReply);

  const shown: Message[] = [{ id: GREETING_ID, role: "assistant", content: t.greeting, lang: language }, ...messages];
  if (draft) shown.push({ id: DRAFT_ID, role: "assistant", content: draft, lang: language });

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" aria-label={t.title}>
          <MessageCircle />
          <span className="hidden sm:inline">{t.tab}</span>
        </Button>
      </SheetTrigger>

      <SheetContent showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <SheetTitle className="text-lg">{t.title}</SheetTitle>
            <SheetDescription className="text-xs">{t.subtitle}</SheetDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <div className="flex rounded-md bg-muted p-0.5 text-xs" role="group" aria-label={t.language}>
              {(["en", "yo"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => chooseLanguage(code)}
                  aria-pressed={language === code}
                  disabled={loading}
                  className={cn(
                    "rounded px-2 py-1 font-medium transition-colors disabled:opacity-50",
                    language === code ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code === "en" ? "EN" : "Yorùbá"}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon-sm" onClick={clearChat} aria-label={t.newChat} title={t.newChat}>
              <RotateCcw />
            </Button>
            <SheetClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t.close}>
                <X />
              </Button>
            </SheetClose>
          </div>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {shown.map((m) => (
            <div key={m.id} className={cn("flex items-end gap-1.5", m.role === "user" ? "justify-end" : "justify-start")}>
              <div
                lang={m.lang}
                className={cn(
                  "max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                  m.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted text-foreground",
                )}
              >
                {m.content}
              </div>
              {canReplay(m) && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-muted-foreground"
                  aria-label={playing === m.id ? "Stop reading" : "Read aloud"}
                  onClick={() => (playing === m.id ? stopSpeaking() : void playMessage(m, true))}
                >
                  {playing === m.id ? <Square /> : <Volume2 />}
                </Button>
              )}
            </div>
          ))}

          {/* Typing dots, until the first words arrive */}
          {loading && !draft && (
            <div className="flex w-fit gap-1 rounded-2xl rounded-bl-md bg-muted px-3.5 py-3" aria-label="Writing a reply">
              {[0, 150, 300].map((delay) => (
                <span key={delay} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${delay}ms` }} />
              ))}
            </div>
          )}

          {/* One card per slot the assistant suggested; each books in one tap. */}
          {suggestions.length > 0 && (
            <section className="space-y-2 pt-1" aria-label={t.slots}>
              <h3 className="font-sans text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.slots}</h3>
              {suggestions.map((s) => {
                const key = `${s.doctorId}|${s.date}|${s.timeSlot}`;
                return (
                  <div key={key} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{s.doctorName}</p>
                      <p className="text-[13px] text-muted-foreground tabular-nums">
                        {t.day(s.date)} · {s.timeSlot.slice(0, 5)}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => book(s)} disabled={!!booking}>
                      {booking === key ? t.booking : t.book}
                    </Button>
                  </div>
                );
              })}
            </section>
          )}

          <div ref={bottomRef} />
        </div>

        <div className="border-t border-border px-4 py-3">
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              rows={2}
              maxLength={600}
              lang={language}
              className="min-h-0 resize-none"
            />
            <Button size="icon" onClick={handleSend} disabled={loading || !input.trim()} aria-label={t.send}>
              <SendHorizontal />
            </Button>
          </div>
          {VOICE_ENABLED && (
            <VoiceControls
              active={open}
              disabled={loading}
              onTranscript={(text) => {
                const next = input.trim() ? `${input.trim()} ${text}` : text;
                expectedTranscriptRef.current = next.trim();
                setInput(next);
              }}
              onBeforeRecord={stopSpeaking}
              speakerSupported={tts.supported}
              language={language}
              speakerOn={tts.enabled}
              speaking={tts.speaking}
              onToggleSpeaker={tts.toggle}
            />
          )}
          <p className="mt-2 hidden text-xs text-muted-foreground sm:block">{t.hint}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
