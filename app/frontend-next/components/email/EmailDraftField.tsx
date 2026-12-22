import type { ChangeEvent } from "react";
import type { emailText } from "@/lib/email-text";

interface EmailDraftFieldProps {
  label: "Subject" | "Message";
  text: ReturnType<typeof emailText>;
  onChange: (value: string) => void;
}

export function EmailDraftField({ label, text, onChange }: EmailDraftFieldProps) {
  const id = `email-${label.toLowerCase()}`;
  const props = {
    id,
    required: true,
    value: text.raw,
    "aria-invalid": text.error ? true : undefined,
    "aria-describedby": `${id}-error ${id}-count`,
    ref: (node: HTMLInputElement | HTMLTextAreaElement | null) => node?.setCustomValidity(text.error),
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <label htmlFor={id} className="text-sm font-medium text-ink-700">{label}</label>
        <span id={`${id}-count`} className={`text-xs tabular-nums ${text.error ? "font-semibold text-rust-600" : "text-ink-500"}`}>
          {text.length.toLocaleString("en-US")} / {text.limit.toLocaleString("en-US")}<span className="sr-only"> characters</span>
        </span>
      </div>
      {label === "Subject" ? (
        <input {...props} className="input-base scroll-mt-16" placeholder="How can we help?" />
      ) : (
        <textarea {...props} className="input-base min-h-[clamp(8rem,100dvh-13rem,16rem)] scroll-mt-16 resize-y py-3" placeholder="Write a clear message…" />
      )}
      <p id={`${id}-error`} role="status" className="text-xs font-medium text-rust-600 empty:mt-0">{text.error}</p>
    </div>
  );
}
