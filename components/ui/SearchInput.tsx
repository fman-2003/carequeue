"use client";

import { useState, useEffect, useEffectEvent, useRef } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

interface Props {
  placeholder?: string;
  onSearch: (value: string) => void;
  debounceMs?: number;
  /** Starting text, e.g. a search kept in the URL. */
  defaultValue?: string;
}

export default function SearchInput({
  placeholder = "Search...",
  onSearch,
  debounceMs = 300,
  defaultValue = "",
}: Props) {
  const [value, setValue] = useState(defaultValue);
  const lastSent = useRef(defaultValue);

  // useEffectEvent: always calls the latest onSearch without making the
  // timer below restart each time the parent passes a new function.
  const send = useEffectEvent((text: string) => {
    if (text === lastSent.current) return;
    lastSent.current = text;
    onSearch(text);
  });

  useEffect(() => {
    const timer = setTimeout(() => send(value.trim()), debounceMs);
    return () => clearTimeout(timer);
  }, [value, debounceMs]);

  return (
    <div className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={placeholder}
        maxLength={60}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => setValue("")}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
