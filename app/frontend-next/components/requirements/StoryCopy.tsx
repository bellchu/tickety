"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { controlScrollMargins, inputStyle, keepControlInView } from "./fields";

type Feedback = { snapshot: number } & (
  | { state: "copying" | "copied" | "unavailable" }
  | { state: "blocked"; text: string }
);

interface StoryCopyProps {
  reference: string;
  snapshot: number;
  enabled: boolean;
  getText: () => string;
  onPendingChange: (pending: boolean) => void;
  children?: ReactNode;
}

export function StoryCopy({ reference, snapshot, enabled, getText, onPendingChange, children }: StoryCopyProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const copying = feedback?.state === "copying";
  const visible = copying || (enabled && feedback?.snapshot === snapshot) ? feedback : null;
  const button = useRef<HTMLButtonElement>(null);
  const manual = useRef<HTMLTextAreaElement>(null);
  const announced = useRef<Feedback | null>(null);
  const statusId = useId();

  async function copy() {
    if (!enabled || copying) return;
    let text: string;
    try {
      text = getText();
    } catch {
      setFeedback({ state: "unavailable", snapshot });
      return;
    }
    onPendingChange(true);
    setFeedback({ state: "copying", snapshot });
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ state: "copied", snapshot });
    } catch {
      setFeedback({ state: "blocked", snapshot, text });
    } finally {
      onPendingChange(false);
    }
  }

  function feedbackRef(node: HTMLDivElement | null) {
    if (!node || !visible || announced.current === visible) return;
    announced.current = visible;
    if (node.ownerDocument.activeElement === button.current) node.scrollIntoView({ block: "nearest" });
  }

  function selectText() {
    const field = manual.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.select();
    field.scrollIntoView({ block: "center" });
  }

  return (
    <div className={`mt-3 space-y-2 [overflow-wrap:anywhere] ${controlScrollMargins}`} onFocus={keepControlInView}>
      <div ref={feedbackRef} className="scroll-mt-20 scroll-mb-4 space-y-2 lg:scroll-mt-5">
        <div className="flex flex-wrap gap-2">
          <Button
            ref={button}
            size="sm" variant="secondary"
            aria-label={`Copy story · ${reference}`}
            aria-describedby={visible ? statusId : undefined}
            aria-busy={copying}
            aria-disabled={!enabled || copying}
            disabled={!enabled && !copying}
            onClick={copy}
          >Copy story</Button>
          {children}
        </div>
        <p role="status" id={statusId} aria-atomic="true" className="text-sm font-medium text-ink-600 empty:hidden">
          {visible?.state === "copying" && `Copying ${reference}…`}
          {visible?.state === "copied" && `Copied ${reference} to the clipboard.`}
          {visible?.state === "unavailable" && `Couldn’t prepare ${reference}. Refresh the initiative and try again.`}
          {visible?.state === "blocked" && `Couldn’t copy ${reference}. Select the text below and use your device’s Copy command.`}
        </p>
        {visible?.state === "blocked" && <Button size="sm" variant="secondary" onClick={selectText}>
          Select story text
        </Button>}
      </div>
      {visible?.state === "blocked" && <textarea
        ref={manual}
        readOnly
        aria-label={`Story text · ${reference}`}
        className={`${inputStyle} max-h-[40dvh] font-mono`}
        rows={6}
        value={visible.text}
      />}
    </div>
  );
}
