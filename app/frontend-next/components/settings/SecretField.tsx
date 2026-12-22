"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";

interface SecretFieldProps {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
}

export function SecretField({ label, value = "", onChange, placeholder, disabled = false }: SecretFieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const stored = value.includes("****");
  const canReveal = !disabled && !stored && Boolean(value);
  if (revealed && !canReveal) setRevealed(false);
  const visible = revealed && canReveal;
  const action = visible ? "Hide" : "Show";

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor={id} className="text-sm font-medium text-ink-600">{label}</label>
        {stored && (
          <span id={`${id}-stored`} className="rounded-full border border-moss-500/30 bg-moss-500/10 px-2 py-0.5 text-xs font-medium text-moss-600">
            Stored<span className="sr-only">. Enter a new value to replace it.</span>
          </span>
        )}
      </div>
      <div
        className="flex gap-2"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setRevealed(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setRevealed(false);
        }}
      >
        <input
          id={id}
          type={visible ? "text" : "password"}
          aria-describedby={stored ? `${id}-stored` : undefined}
          value={stored ? "" : value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={stored ? "Type to replace" : placeholder}
          className="input-base flex-1"
          disabled={disabled}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <Button
          variant="secondary"
          className="w-16 shrink-0 px-2"
          aria-label={`${action} ${label}`}
          aria-controls={id}
          disabled={!canReveal}
          onClick={() => setRevealed(!visible)}
        >
          {action}
        </Button>
      </div>
    </div>
  );
}
