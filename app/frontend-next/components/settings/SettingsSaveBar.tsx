import { useRef } from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface SettingsSaveBarProps {
  dirty: boolean;
  canSave: boolean;
  blockedReason?: string;
  onReview?: () => void;
  pending: boolean;
  saved: boolean;
  error?: string;
  onSave: () => void;
  onDismiss: () => void;
}

export function SettingsSaveBar({ dirty, canSave, blockedReason, onReview, pending, saved, error, onSave, onDismiss }: SettingsSaveBarProps) {
  const restoreFocus = useRef(false);
  function focusResult(button: HTMLButtonElement | null) {
    if (!button || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) button.focus({ preventScroll: true });
  }

  if (!dirty && !pending && !saved && !error) return null;
  const complete = saved && !dirty;
  const message = pending
    ? "Saving changes…"
    : complete
      ? "Changes saved"
      : !canSave
        ? blockedReason ?? "Enter a replacement value or discard your changes."
        : "Unsaved changes";

  return (
    <section
      aria-label="Configuration changes"
      className={cn(
        "bottom-4 z-30 [@media(min-height:24rem)]:sticky flex min-w-0 gap-2 rounded-xl border border-linen-400 bg-linen-50 p-3 shadow-[var(--shadow-raised)] sm:gap-4 sm:px-4",
        complete ? "items-center justify-between" : "flex-col min-[32rem]:flex-row min-[32rem]:items-center min-[32rem]:justify-between"
      )}
    >
      {error && !onReview ? (
        <div role="alert" className="flex min-w-0 items-start gap-2 text-sm leading-5 text-rust-600">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="max-h-[min(7rem,19svh)] min-w-0 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">{error}</p>
        </div>
      ) : (
        <p role="status" className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink-600">
          {complete && <CheckCircle2 className="h-4 w-4 shrink-0 text-moss-600" aria-hidden="true" />}
          {onReview && !pending ? (
            <button type="button" className="min-h-11 rounded text-left font-semibold text-rust-600 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]" onClick={onReview}>
              {message}
            </button>
          ) : message}
        </p>
      )}
      <div className="flex shrink-0 items-center justify-end gap-2">
        <Button ref={complete ? focusResult : undefined} variant="secondary" className="px-3" disabled={pending} onClick={onDismiss}>
          {complete ? "Dismiss" : "Discard"}
        </Button>
        {!complete && (
          <Button
            className="px-3"
            ref={!pending && (error || saved) ? focusResult : undefined}
            onClick={(event) => {
              restoreFocus.current = event.currentTarget === document.activeElement;
              onSave();
            }}
            disabled={!canSave}
            pending={pending}
            pendingLabel="Saving…"
            leadingIcon={<Save className="h-4 w-4" />}
          >
            {error ? "Retry save" : "Save Changes"}
          </Button>
        )}
      </div>
    </section>
  );
}
