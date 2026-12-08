"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { makeSpeakable, splitForSpeech } from "@/lib/utils/speakable";
import { logVoiceTiming } from "@/lib/utils/voiceMetrics";

/** Remembers the speaker button. A convenience only. */
const STORAGE_KEY = "cq_voice_replies";

function isSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

const normalise = (lang: string) => lang.replace("_", "-").toLowerCase();

function best(list: SpeechSynthesisVoice[]): SpeechSynthesisVoice {
  // A voice stored on the device needs no network and starts faster.
  return list.find((voice) => voice.localService) ?? list[0];
}

/** Nigerian English first, then British English, then any English voice. */
function pickVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => normalise(v.lang).startsWith("en"));
  for (const lang of ["en-ng", "en-gb"]) {
    const matches = english.filter((v) => normalise(v.lang) === lang);
    if (matches.length > 0) return best(matches);
  }
  return english.length > 0 ? best(english) : null;
}

export function useTextToSpeech() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const supportedRef = useRef(false);
  const enabledRef = useRef(false);
  const mountedRef = useRef(false);
  const unlockedRef = useRef(false);
  /** A new number for every speech. Late events from an old speech are ignored. */
  const runIdRef = useRef(0);
  /** Some browsers stop speaking if the utterance objects are garbage collected. */
  const utterancesRef = useRef<SpeechSynthesisUtterance[]>([]);
  /** Yoruba audio from the server, and the request fetching it. */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFetchRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;

    const ok = isSupported();
    supportedRef.current = ok;
    setSupported(ok);

    if (ok) {
      try {
        if (window.localStorage.getItem(STORAGE_KEY) === "on") {
          enabledRef.current = true;
          setEnabled(true);
        }
      } catch {
        // Private browsing: the button simply starts off.
      }
    }

    return () => {
      mountedRef.current = false;
      // A counter, not a DOM node: bumping it makes late speech events ignore themselves.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      runIdRef.current++;
      utterancesRef.current = [];
      if (supportedRef.current) window.speechSynthesis.cancel();
      audioFetchRef.current?.abort();
      audioRef.current?.pause();
    };
  }, []);

  /** Stops any speech right now. */
  const cancel = useCallback(() => {
    runIdRef.current++;
    utterancesRef.current = [];
    if (supportedRef.current) window.speechSynthesis.cancel();
    audioFetchRef.current?.abort();
    audioRef.current?.pause();
    if (mountedRef.current) setSpeaking(false);
  }, []);

  /** Plays an mp3 (object URL) and keeps `speaking` in step with it. */
  const play = useCallback(async (url: string, runId: number) => {
    const audio = (audioRef.current ??= new Audio());
    audio.src = url;
    audio.onended = audio.onerror = () => {
      if (runIdRef.current === runId && mountedRef.current) setSpeaking(false);
    };
    await audio.play();
  }, []);

  /** Plays Yoruba audio fetched earlier, so a replay costs nothing. */
  const playAudio = useCallback(
    async (url: string) => {
      cancel();
      const runId = runIdRef.current;
      setSpeaking(true);
      try {
        await play(url, runId);
      } catch {
        if (runIdRef.current === runId && mountedRef.current) setSpeaking(false);
      }
    },
    [cancel, play],
  );

  /**
   * Yoruba: browsers have no Yoruba voice, so the server reads the latest
   * chat reply with Spitch and sends back an mp3. Runs when the speaker is
   * on, or with `force` (a replay tap). Returns the audio as an object URL
   * for the caller to keep and replay; the caller revokes it.
   */
  const speakLastReply = useCallback(
    async (force = false): Promise<string | null> => {
      if (!enabledRef.current && !force) return null;
      cancel();
      const runId = runIdRef.current;
      const controller = new AbortController();
      audioFetchRef.current = controller;
      setSpeaking(true);
      try {
        const res = await fetch("/api/voice/speak", { method: "POST", signal: controller.signal });
        if (!res.ok) throw new Error(`speak ${res.status}`);
        const url = URL.createObjectURL(await res.blob());
        if (runIdRef.current === runId) await play(url, runId);
        return url;
      } catch {
        // Voice is extra: the reply is already on screen.
        if (runIdRef.current === runId && mountedRef.current) setSpeaking(false);
        return null;
      }
    },
    [cancel, play],
  );

  /**
   * Safari on iPhone only allows speech that was started by a tap. Playing
   * one silent utterance inside a tap lets later replies speak. Best effort.
   */
  const unlock = useCallback(() => {
    if (!supportedRef.current || unlockedRef.current) return;
    unlockedRef.current = true;
    const silent = new SpeechSynthesisUtterance("");
    silent.volume = 0;
    window.speechSynthesis.speak(silent);
  }, []);

  /** Speaks the text when the speaker button is on, or always with `force` (a replay tap). */
  const speak = useCallback((text: string, force = false) => {
    if (!supportedRef.current || (!enabledRef.current && !force)) return;

    const synth = window.speechSynthesis;
    synth.cancel();
    const runId = ++runIdRef.current;

    const chunks = splitForSpeech(makeSpeakable(text));
    if (chunks.length === 0) {
      if (mountedRef.current) setSpeaking(false);
      return;
    }

    const voice = pickVoice(synth.getVoices());
    const startedAt = performance.now();
    const utterances = chunks.map((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      if (voice) utterance.voice = voice;
      utterance.lang = voice ? voice.lang : "en";
      if (index === 0) {
        utterance.onstart = () => {
          if (runIdRef.current !== runId) return;
          logVoiceTiming("tts-start", performance.now() - startedAt, {
            chunks: chunks.length,
            voice: voice ? voice.name : "default",
          });
        };
      }

      const finished = () => {
        if (runIdRef.current !== runId || !mountedRef.current) return;
        if (index === chunks.length - 1) setSpeaking(false);
      };
      utterance.onend = finished;
      utterance.onerror = () => {
        if (runIdRef.current === runId && mountedRef.current) {
          setSpeaking(false);
        }
      };
      return utterance;
    });

    utterancesRef.current = utterances;
    if (mountedRef.current) setSpeaking(true);
    utterances.forEach((utterance) => synth.speak(utterance));
  }, []);

  /** The speaker button. Turning it on counts as the tap that unlocks speech. */
  const toggle = useCallback(() => {
    if (!supportedRef.current) return;

    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);

    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {
      // Not remembered, but the button still works for this visit.
    }

    if (next) unlock();
    else cancel();
  }, [unlock, cancel]);

  return { supported, enabled, speaking, toggle, speak, speakLastReply, playAudio, cancel, unlock };
}
