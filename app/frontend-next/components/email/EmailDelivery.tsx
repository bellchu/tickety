"use client";

import { useRef } from "react";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { Send, WifiOff } from "lucide-react";
import { Alert, Button } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { isOnline, useOnline } from "@/lib/connection";
import type { EmailSendInput } from "@/lib/types";

const mutationKey = ["send-email"];

export function useEmailDelivery(onAccepted: () => void) {
  const client = useQueryClient();
  const deliveryRef = useRef<HTMLDivElement>(null);
  const online = useOnline();
  const pending = useIsMutating({ mutationKey }) > 0;
  const mutation = useMutation({
    mutationKey,
    networkMode: "always",
    retry: false,
    mutationFn: async (message: EmailSendInput) => {
      const result = await api.sendEmail(message);
      if (result?.status !== "accepted" || !Number.isInteger(result.recipient_count) || result.recipient_count < 1) {
        throw new Error("Send not confirmed");
      }
      return result.recipient_count;
    },
    onSuccess: onAccepted,
  });

  function send(message: EmailSendInput) {
    if (!online || !isOnline() || client.isMutating({ mutationKey })) return;
    deliveryRef.current?.focus({ preventScroll: true });
    deliveryRef.current?.scrollIntoView({ block: "start" });
    mutation.mutate(message);
  }

  function clearNotice() {
    if (mutation.isSuccess || mutation.isError) mutation.reset();
  }

  return { deliveryRef, online, pending, send, clearNotice, accepted: mutation.data, error: mutation.error };
}

interface EmailSendBarProps {
  delivery: ReturnType<typeof useEmailDelivery>;
  count: number;
  enabled: boolean;
  review?: "subject" | "message";
}

export function EmailSendBar({ delivery, count, enabled, review }: EmailSendBarProps) {
  const { deliveryRef, online, pending, accepted, error } = delivery;
  const rejected = error instanceof APIError && error.status >= 400 && error.status < 500 && error.status !== 408;
  const recipients = count === 1 ? "1 recipient" : `${count} recipients`;
  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-linen-300 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div
        ref={deliveryRef}
        role="group"
        aria-label="Email delivery"
        tabIndex={-1}
        className={`min-w-0 scroll-mt-20 rounded-xl empty:hidden ${error || accepted !== undefined ? "w-full" : "sm:flex-1"}`}
      >
        {pending ? (
          <p role="status" className="text-sm font-medium text-ink-600">{count ? `Sending to ${recipients}…` : "Sending email…"} {online ? "Please wait." : "Offline. Waiting for confirmation."}</p>
        ) : error ? (
          <Alert variant="danger" title={rejected ? "Email was not sent" : "Send not confirmed"} className="flex-row gap-2 p-3 text-xs">
            {rejected ? error.message : "Check delivery before sending again to avoid duplicates."}
            <span className="block">Your draft is intact.</span>
          </Alert>
        ) : accepted !== undefined ? (
          <Alert variant="success" title="Email accepted by SendGrid" className="flex-row gap-2 p-3 text-xs">
            {accepted} private {accepted === 1 ? "delivery" : "deliveries"} accepted.
          </Alert>
        ) : review ? (
          <button
            type="button"
            className="min-h-10 text-left text-sm font-semibold text-rust-600 underline underline-offset-4"
            onClick={() => {
              const field = document.getElementById(`email-${review}`);
              field?.focus({ preventScroll: true });
              field?.scrollIntoView({ block: "center" });
            }}
          >
            Review {review}
          </button>
        ) : online ? (
          <p className="text-xs leading-5 text-ink-500">
            {count > 0 && <strong className="block text-ink-700">{recipients}</strong>}
            Each recipient gets a private copy.
          </p>
        ) : null}
      </div>
      <p id="email-connection" role="status" className="flex min-w-0 items-center gap-2 text-xs leading-5 text-ink-600 empty:hidden sm:grow sm:basis-48">
        {!online && !pending && <>
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{count > 0 && <strong className="block text-ink-700">{recipients}</strong>}Reconnect to send email. Nothing is queued.</span>
        </>}
      </p>
      <Button
        type="submit"
        className={`shrink-0 scroll-my-4 sm:ml-auto ${!online && enabled ? "cursor-not-allowed bg-ink-500 hover:bg-ink-500" : ""}`}
        aria-describedby={!online && !pending ? "email-connection" : undefined}
        aria-disabled={!online || !enabled || pending || undefined}
        disabled={!enabled}
        pending={pending}
        pendingLabel="Sending…"
        leadingIcon={<Send className="h-4 w-4" />}
      >
        Send email
      </Button>
    </div>
  );
}
