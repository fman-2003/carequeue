"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";

/**
 * Time left on an offer, ticking every second. It turns red under 10
 * minutes. `clockOffset` is the server's clock minus this device's, taken
 * when the data arrived, so a phone set to the wrong time still counts
 * down right. `onEnd` runs once, at zero.
 */
export function Countdown({
  expiresAt,
  clockOffset = 0,
  onEnd,
}: {
  expiresAt: string;
  clockOffset?: number;
  onEnd?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  const fired = useRef(false);
  const left = new Date(expiresAt).getTime() - now;
  const ended = left <= 0;

  useEffect(() => {
    if (ended) return;
    const timer = setInterval(() => setNow(Date.now() + clockOffset), 1000);
    return () => clearInterval(timer);
  }, [ended, clockOffset]);

  useEffect(() => {
    if (!ended || fired.current) return;
    fired.current = true;
    onEnd?.();
  }, [ended, onEnd]);

  const hours = Math.floor(left / 3_600_000);
  const mins = Math.floor((left % 3_600_000) / 60_000);
  const secs = Math.floor((left % 60_000) / 1000);
  const text = hours > 0 ? `${hours}h ${mins}m` : `${mins}:${String(secs).padStart(2, "0")}`;

  return (
    <Badge className={left < 10 * 60_000 ? "bg-error-light text-error-text" : "bg-warning-light text-warning-text"}>
      {ended ? (
        "Offer ended"
      ) : (
        <>
          {/* Screen readers get the time once, not every second. */}
          <span aria-hidden="true">
            Ends in <span className="font-mono tabular-nums">{text}</span>
          </span>
          <span className="sr-only">Offer open until {new Date(expiresAt).toLocaleTimeString("en-GB", { timeStyle: "short" })}</span>
        </>
      )}
    </Badge>
  );
}
