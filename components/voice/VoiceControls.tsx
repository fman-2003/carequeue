"use client";

import { useEffect } from "react";
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVoiceRecorder } from "@/lib/hooks/useVoiceRecorder";
import { cn } from "@/lib/utils";

interface Props {
  /** True while the chat panel is open. The mic is switched off when it closes. */
  active: boolean;
  /** Stops a new recording from starting while a chat request is running. */
  disabled?: boolean;
  onTranscript: (text: string) => void;
  /** Called when the mic is tapped to start. Used to silence the assistant first. */
  onBeforeRecord?: () => void;
  speakerSupported?: boolean;
  speakerOn?: boolean;
  speaking?: boolean;
  onToggleSpeaker?: () => void;
  /** The language the patient speaks in: "en" or "yo". */
  language?: string;
}

/** The mic (speech to text) and the speaker switch (read replies aloud). */
export default function VoiceControls({
  active,
  disabled = false,
  onTranscript,
  onBeforeRecord,
  speakerSupported = false,
  speakerOn = false,
  speaking = false,
  onToggleSpeaker,
  language = "en",
}: Props) {
  const { status, error, start, stop, cancel } = useVoiceRecorder({ onTranscript, language });

  useEffect(() => {
    if (!active) cancel();
  }, [active, cancel]);

  const recording = status === "recording";
  const transcribing = status === "transcribing";
  const showError = Boolean(error) && status === "idle";

  function handleClick() {
    if (recording) {
      stop();
    } else if (status === "idle") {
      onBeforeRecord?.();
      void start();
    }
  }

  const hint = recording
    ? "Listening… tap again to stop"
    : transcribing
      ? "Writing down what you said…"
      : speaking
        ? "Speaking… tap the speaker to mute"
        : "Tap the mic and speak (up to 30 seconds)";

  return (
    <div className="mt-3 flex items-center gap-2">
      <Button
        type="button"
        size="icon"
        onClick={handleClick}
        disabled={(disabled && status === "idle") || transcribing}
        aria-label={recording ? "Stop recording" : "Start recording"}
        aria-pressed={recording}
        className={cn("rounded-full", recording && "animate-pulse bg-error-text text-white hover:bg-error-text/90")}
      >
        {recording ? <Square /> : <Mic />}
      </Button>

      {speakerSupported && onToggleSpeaker && (
        <Button
          type="button"
          size="icon"
          variant={speakerOn ? "secondary" : "outline"}
          onClick={onToggleSpeaker}
          aria-label={speakerOn ? "Turn voice replies off" : "Turn voice replies on"}
          aria-pressed={speakerOn}
          className="rounded-full"
        >
          {speakerOn ? <Volume2 /> : <VolumeX />}
        </Button>
      )}

      <p className={cn("text-xs", showError ? "text-error-text" : "text-muted-foreground")} aria-live="polite">
        {showError ? error : hint}
      </p>
    </div>
  );
}
