"use client";

import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { MessageCircle, RotateCcw, SendHorizontal, X } from "lucide-react";
import { useSession } from "@/components/layout/SessionProvider";
import VoiceControls from "@/components/voice/VoiceControls";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { logVoiceTiming, startTimer } from "@/lib/utils/voiceMetrics";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { streamChat } from "@/lib/hooks/chatStream";
import { CHAT_TEXT, greetingFor } from "@/lib/i18n/chat";
import { cn } from "@/lib/utils";
import type { Language } from "@/lib/constants";
import type { ChatAction } from "@/lib/ai/agent/actions";

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  lang: Language;
};

// Fixed into the build. The mic is hidden unless this is "true".
const VOICE_ENABLED = process.env.NEXT_PUBLIC_VOICE_ENABLED === "true";
const GREETING_ID = 0;
const DRAFT_ID = -1;

/**
 * Tunji, the assistant for every role, in a side sheet opened from the top bar.
 * Replies stream in from /api/chat; the conversation is kept on the server,
 * so this only holds what is on screen. What Tunji may do for each role is
 * decided on the server. Tunji never acts by itself: it offers buttons
 * (Book, Join waitlist, Confirm...) and the user's tap calls the app's
 * normal API route, which checks everything again.
 * Voice: in English, the mic types what you say. Replies are text only.
 */
export default function AssistantPanel() {
  const { role } = useSession();
  const { mutate: refresh } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState<string | null>(null); // the reply as it streams in
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [actions, setActions] = useState<ChatAction[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const [chosenLanguage, setChosenLanguage] = useState<Language | null>(null);

  const nextId = useRef(GREETING_ID + 1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // The text voice put in the box, so we can tell if the patient changed it.
  const expectedTranscriptRef = useRef<string | null>(null);

  // Same key as other pages, so SWR shares one request.
  const { data: me } = useSWR<{ user?: { preferredLanguage?: Language } }>("/api/users/me", fetcher);
  const language: Language = chosenLanguage ?? me?.user?.preferredLanguage ?? "en";
  const t = CHAT_TEXT[language];

  // Leaving the dashboard stops a reply that is still streaming.
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, draft, loading, actions, open]);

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

  async function sendMessage(text: string) {
    const userMessage = text.trim();
    if (!userMessage || loading) return;

    // Was this text spoken? If so, did the patient change it before sending?
    const transcript = expectedTranscriptRef.current;
    expectedTranscriptRef.current = null;
    const fromVoice = transcript !== null;
    if (fromVoice) logVoiceTiming("transcript-check", null, { edited: userMessage !== transcript });
    const elapsed = startTimer();

    setActions([]);
    add({ role: "user", content: userMessage, lang: language });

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
            setActions(event.actions);
          } else {
            problem = event.message;
          }
        },
        controller.signal,
      );
      if (VOICE_ENABLED) logVoiceTiming("chat", elapsed(), { ok: !problem, fromVoice });
    } catch (err) {
      if (controller.signal.aborted) return;
      problem = err instanceof ApiError ? err.message : t.failed;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setDraft(null);
      setLoading(false);
    }

    const finished = reply.trim();
    const answer: Message | null = finished ? { id: nextId.current++, role: "assistant", content: finished, lang: language } : null;
    const notice: Message | null = problem ? { id: nextId.current++, role: "assistant", content: problem, lang: language } : null;
    setMessages((prev) => [...prev, ...(answer ? [answer] : []), ...(notice ? [notice] : [])]);
  }

  function handleSend() {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    void sendMessage(text);
  }

  /** Runs one button: the request the server built, to one of the app's own API routes. */
  async function runAction(action: ChatAction) {
    if (!action.request.url.startsWith("/api/")) return; // only our own routes
    setRunning(action.ref);
    setActions([]);
    try {
      await api(action.request.url, {
        method: action.request.method,
        ...(action.request.body && { body: JSON.stringify(action.request.body) }),
      });
      say(t.done[action.kind]);
      // Lists, counts and notifications on screen pick up the change.
      void refresh((key) => typeof key === "string" && key.startsWith("/api/") && key !== "/api/users/me");
    } catch (err) {
      say(t.actionFailed(err instanceof ApiError ? err.message : t.failed));
    } finally {
      setRunning(null);
    }
  }

  function clearChat() {
    abortRef.current?.abort();
    setMessages([]);
    setDraft(null);
    setActions([]);
    setInput("");
    api("/api/chat", { method: "DELETE" }).catch(() => {});
  }

  const shown: Message[] = [{ id: GREETING_ID, role: "assistant", content: greetingFor(language, role), lang: language }, ...messages];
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

        <p className="border-b border-border bg-muted/50 px-4 py-2 text-xs text-muted-foreground">{t.aiNotice}</p>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {shown.map((m) => (
            <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div
                lang={m.lang}
                className={cn(
                  "max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                  m.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted text-foreground",
                )}
              >
                {m.content}
              </div>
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

          {/* One card per action Tunji offered; nothing happens until the user taps. */}
          {actions.length > 0 && (
            <section className="space-y-2 pt-1" aria-label={t.actions}>
              <h3 className="font-sans text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.actions}</h3>
              {actions.map((a) => (
                <div key={a.ref} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.name}</p>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                      {a.kind === "revoke_invite" && a.date
                        ? t.expires(a.date)
                        : [a.date && t.day(a.date), a.time, a.note].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Button size="sm" variant={a.kind === "decline_request" || a.kind === "revoke_invite" ? "outline" : "default"} onClick={() => runAction(a)} disabled={!!running}>
                    {running === a.ref ? t.working : t.button[a.kind]}
                  </Button>
                </div>
              ))}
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
          {/* Voice notes are English only; in Yoruba the patient types. */}
          {VOICE_ENABLED && language === "en" && (
            <VoiceControls
              active={open}
              disabled={loading}
              onTranscript={(text) => {
                const next = input.trim() ? `${input.trim()} ${text}` : text;
                expectedTranscriptRef.current = next.trim();
                setInput(next);
              }}
            />
          )}
          <p className="mt-2 hidden text-xs text-muted-foreground sm:block">{t.hint}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
