"use client";

import { useId, useRef, useState, type ReactNode, type RefCallback } from "react";
import { controlScrollMargins, keepControlInView, panelStyle } from "./fields";

export function useRequirementFormNavigation(unsaved: boolean, busy: boolean, clearNotice: () => void) {
  const [transition, setTransition] = useState<(() => void) | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const destination = useRef<"title" | "return" | null>(null);

  function request(change: () => void) {
    if (busy) return;
    const apply = () => {
      clearNotice();
      change();
    };
    if (unsaved) setTransition(() => apply);
    else apply();
  }

  function switchEditor(action: () => void, trigger = document.activeElement?.closest("button") ?? null) {
    request(() => {
      opener.current = trigger;
      destination.current = "title";
      action();
    });
  }

  function cancelEditor(action: () => void) {
    request(() => {
      destination.current = "return";
      action();
    });
  }

  function titleRef(title: HTMLHeadingElement | null) {
    if (!title || destination.current !== "title") return;
    destination.current = null;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  }

  function newButtonRef(button: HTMLButtonElement | null) {
    if (!button || destination.current !== "return") return;
    destination.current = null;
    const target = opener.current?.isConnected && !opener.current.disabled ? opener.current : button;
    opener.current = null;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
  }

  function keepEditing() {
    destination.current = "title";
    setTransition(null);
  }

  function discard() {
    if (busy) return;
    setTransition(null);
    transition?.();
  }

  return { switchEditor, cancelEditor, titleRef, newButtonRef, confirming: Boolean(transition), keepEditing, discard };
}

interface RequirementFormProps {
  title: string;
  titleRef: RefCallback<HTMLHeadingElement>;
  saving: boolean;
  onSubmit: () => void;
  children: ReactNode;
}

export function RequirementForm({ title, titleRef, saving, onSubmit, children }: RequirementFormProps) {
  const titleId = useId();
  return (
    <form
      className={`${panelStyle} ${controlScrollMargins} min-w-0 [overflow-wrap:anywhere]`}
      aria-labelledby={titleId}
      aria-busy={saving}
      onFocus={keepControlInView}
      onSubmit={event => {
        event.preventDefault();
        if (!saving) onSubmit();
      }}
    >
      <fieldset className="min-w-0 space-y-4" disabled={saving}>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="scroll-mt-20 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-5">
          {title}
        </h2>
        {children}
      </fieldset>
    </form>
  );
}
