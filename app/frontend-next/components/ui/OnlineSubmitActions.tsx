"use client";

import { useId, useSyncExternalStore, type ReactNode } from "react";
import { onlineManager } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { Button } from "./Button";

interface OnlineSubmitActionsProps<T> {
  value: T | null;
  label: string;
  pendingLabel: string;
  offlineMessage: string;
  leadingIcon?: ReactNode;
  pending: boolean;
  onClose: () => void;
  onSubmit: (value: T) => void;
}

function isOnline() {
  return onlineManager.isOnline();
}

export function OnlineSubmitActions<T extends object>({
  value, label, pendingLabel, offlineMessage, leadingIcon, pending, onClose, onSubmit,
}: OnlineSubmitActionsProps<T>) {
  const online = useSyncExternalStore(onlineManager.subscribe, isOnline, () => true);
  const statusId = useId();
  const canSubmit = online && !pending && value !== null;
  const submit = () => {
    if (canSubmit && isOnline()) onSubmit(value);
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      <p id={statusId} role="status" className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-xs leading-5 text-ink-600 empty:hidden">
        {!online && <>
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          {pending ? "Offline. Waiting for confirmation." : offlineMessage}
        </>}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button
          onClick={submit}
          leadingIcon={leadingIcon}
          aria-describedby={online ? undefined : statusId}
          aria-disabled={!canSubmit || undefined}
          className={!online && !pending ? "cursor-not-allowed bg-ink-500 hover:bg-ink-500" : undefined}
          pending={pending}
          pendingLabel={pendingLabel}
          disabled={value === null}
        >{label}</Button>
      </div>
    </div>
  );
}
