"use client";

import { useId, useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui";
import type { TimeEntryInput } from "@/lib/time-entry";

interface TimeEntryActionsProps {
  entry: TimeEntryInput | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (entry: TimeEntryInput) => void;
}

function isOnline() {
  return onlineManager.isOnline();
}

export function TimeEntryActions({ entry, pending, onClose, onSubmit }: TimeEntryActionsProps) {
  const online = useSyncExternalStore(onlineManager.subscribe, isOnline, () => true);
  const statusId = useId();
  const canRecord = online && !pending && entry !== null;
  const record = () => {
    if (canRecord && isOnline()) onSubmit(entry);
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      <p id={statusId} role="status" className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-xs leading-5 text-ink-600 empty:hidden">
        {!online && <>
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          {pending ? "Offline. Waiting for confirmation." : "You’re offline. Reconnect to record time."}
        </>}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button
          onClick={record}
          aria-describedby={online ? undefined : statusId}
          aria-disabled={!canRecord || undefined}
          className={!online && !pending ? "cursor-not-allowed bg-ink-500 hover:bg-ink-500" : undefined}
          pending={pending}
          pendingLabel="Recording…"
          disabled={!entry}
        >Record time</Button>
      </div>
    </div>
  );
}
