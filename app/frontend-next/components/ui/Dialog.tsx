"use client";

import {
  type ReactNode,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "./Button";
import { cn } from "@/lib/utils";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  closeOnBackdrop?: boolean;
  dismissible?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  role?: "dialog" | "alertdialog";
  className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  closeLabel = "Close dialog",
  closeOnBackdrop = true,
  dismissible = true,
  initialFocusRef,
  returnFocusRef,
  role = "dialog",
  className,
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const showDialog = useCallback((element: HTMLDialogElement | null) => {
    if (!element) return;
    element.showModal();
    (initialFocusRef?.current ?? closeButtonRef.current)?.focus();
    return () => {
      element.close();
      returnFocusRef?.current?.focus();
    };
  }, [returnFocusRef, initialFocusRef]);

  if (!open) return null;

  return (
    <dialog
      ref={showDialog}
      role={role}
      closedby={dismissible ? "closerequest" : "none"}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-center justify-center overflow-hidden border-0 bg-transparent p-3 text-inherit open:flex backdrop:bg-[var(--color-overlay)] backdrop:backdrop-blur-[2px] sm:p-6"
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onOpenChange(false);
      }}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || event.button !== 0) return;
        event.preventDefault();
        if (dismissible && closeOnBackdrop) onOpenChange(false);
      }}
    >
      <div
        className={cn(
          "max-h-full w-full max-w-lg flex-col overflow-y-auto sm:[@media(min-height:36rem)]:flex overscroll-contain rounded-2xl border border-linen-400 bg-linen-50 shadow-[var(--shadow-raised)] animate-fade-in",
          className
        )}
      >
        <div className="sm:[@media(min-height:36rem)]:overflow-y-auto">
          <div className="flex items-start gap-2 border-b border-linen-400 p-4 sm:gap-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="break-words text-base font-semibold tracking-[-0.01em] text-ink-700 [overflow-wrap:anywhere]">
                {title}
              </h2>
              {description && (
                <div id={descriptionId} className="mt-1 break-words text-sm leading-5 text-ink-500 [overflow-wrap:anywhere]">
                  {description}
                </div>
              )}
            </div>
            {dismissible && (
              <IconButton
                ref={closeButtonRef}
                icon={<X className="h-4 w-4" />}
                aria-label={closeLabel}
                size="sm"
                onClick={() => onOpenChange(false)}
                className="-mr-1 -mt-1"
              />
            )}
          </div>
          {children && <div className="p-4 sm:px-6 sm:py-5">{children}</div>}
        </div>
        {footer && (
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-linen-400 bg-linen-100 p-4 [&>*]:w-full xs:flex-row xs:flex-wrap xs:justify-end xs:[&>*]:w-auto sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  onConfirm: () => void | Promise<void>;
  returnFocusRef?: DialogProps["returnFocusRef"];
  confirmLabel?: string;
  pendingLabel?: string;
  cancelLabel?: string;
  failureMessage?: string;
  destructive?: boolean;
  pending?: boolean;
}

export function ConfirmDialog({ open, ...props }: ConfirmDialogProps) {
  return open ? <OpenConfirmation {...props} /> : null;
}

function OpenConfirmation({
  onOpenChange,
  title,
  description,
  onConfirm,
  returnFocusRef,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  failureMessage = "We couldn’t confirm the result. Check the latest status before trying again.",
  destructive = false,
  pendingLabel = destructive ? "Removing…" : "Saving…",
  pending: externalPending = false,
}: Omit<ConfirmDialogProps, "open">) {
  const [status, setStatus] = useState<"idle" | "submitting" | "failed">("idle");
  const pending = externalPending || status === "submitting";
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const confirm = async () => {
    if (pending || submitting.current) return;
    submitting.current = true;
    try {
      const result = onConfirm();
      if (!result) return;
      setStatus("submitting");
      await result;
      setStatus("idle");
    } catch {
      setStatus("failed");
    } finally {
      submitting.current = false;
    }
  };
  const requestClose = (nextOpen: boolean) => {
    if (!pending && !submitting.current) onOpenChange(nextOpen);
  };

  return (
    <Dialog
      open
      onOpenChange={requestClose}
      title={title}
      description={
        <>
          {description}
          {status === "failed" && (
            <span
              role="alert"
              ref={node => { if (node && node.ownerDocument.activeElement === node.ownerDocument.body) cancelRef.current?.focus(); }}
              className="mt-3 block rounded-lg bg-[var(--color-danger-soft)] p-3 text-semantic-danger"
            >
              {failureMessage}
            </span>
          )}
        </>
      }
      role="alertdialog"
      closeOnBackdrop={!pending}
      dismissible={!pending}
      initialFocusRef={cancelRef}
      returnFocusRef={returnFocusRef}
      footer={
        <>
          <Button ref={cancelRef} variant="secondary" onClick={() => requestClose(false)} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            onClick={confirm}
            pending={pending}
            pendingLabel={pendingLabel}
          >
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
