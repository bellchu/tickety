"use client";

import { type RefObject, useId, useRef } from "react";
import { Search, X } from "lucide-react";
import { IconButton } from "@/components/ui/Button";

interface SearchFieldProps {
  label: string;
  showLabel?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  clearLabel: string;
  placeholder: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

export function SearchField({ label, showLabel, inputRef, clearLabel, placeholder, value, error, onChange }: SearchFieldProps) {
  const localInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? localInput;
  const inputId = useId();
  const errorId = useId();
  return (
    <div className="min-w-0 flex-1">
      {showLabel && <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-ink-700">{label}</label>}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
        <input
          id={inputId}
          ref={input}
          type="search"
          className="input-base input-search min-h-10 pr-11! [&::-webkit-search-cancel-button]:hidden"
          value={value}
          placeholder={placeholder}
          aria-label={showLabel ? undefined : label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {value && (
          <IconButton
            type="button"
            className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
            aria-label={clearLabel}
            icon={<X className="h-4 w-4" />}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          />
        )}
      </div>
      {error && <p id={errorId} role="alert" className="mt-2 text-xs text-semantic-danger">{error}</p>}
    </div>
  );
}
