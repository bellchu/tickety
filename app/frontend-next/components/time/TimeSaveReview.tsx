"use client";

import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Dialog } from "@/components/ui";
import { api } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import { formatDuration, matchesTimeEntry, refreshTimeReports, timeEntryPageKey, type TimeEntryInput } from "@/lib/time-entry";

interface TimeSaveReviewProps {
  draft: TimeEntryInput;
  author: string;
  reportUserId?: string;
  limit: number;
  onEdit: () => void;
  onDiscard: () => void;
}

export function TimeSaveReview({ draft, author, reportUserId, limit, onEdit, onDiscard }: TimeSaveReviewProps) {
  const { ticketId, description, minutes } = draft;
  const client = useQueryClient();
  const resultRef = useRef<HTMLDivElement>(null);
  const recent = useQuery({
    queryKey: timeEntryPageKey(ticketId, reportUserId, limit, 0),
    queryFn: () => api.getTimeEntries({ ticketId, userId: reportUserId, limit, offset: 0 }),
    retry: false,
  });
  const matches = recent.data?.entries.filter(item => matchesTimeEntry(item, draft, author)) ?? [];
  const latest = matches[0];
  const checkAgain = () => {
    resultRef.current?.focus();
    void refreshTimeReports(client, ticketId);
  };

  return (
    <Dialog
      open
      onOpenChange={onEdit}
      title="Save not confirmed"
      description="This entry may already be recorded. Check for a match before trying again."
      closeLabel="Return to draft"
      footer={<div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDiscard}>Discard draft</Button>
        <Button variant="secondary" onClick={onEdit}>Back to draft</Button>
      </div>}
    >
      <div className="space-y-3 text-sm text-ink-600 [overflow-wrap:anywhere]">
        <div className="rounded-lg bg-linen-200 px-3 py-2">
          <p className="font-semibold text-ink-700">{formatDuration(minutes)} on <bdi>{ticketId}</bdi></p>
          <p className="mt-1 whitespace-pre-wrap line-clamp-3">{description}</p>
        </div>
        <div ref={resultRef} tabIndex={-1} role="status" aria-atomic="true" className="rounded-xl">
          {recent.isFetching ? "Checking your recent entries…"
            : recent.isPaused || recent.isError ? <Alert role="presentation" variant="warning" density="compact" title="Entries unavailable">Try checking again before recording more time.</Alert>
            : latest ? <Alert role="presentation" variant="warning" density="compact" title={matches.length === 1 ? "One matching entry" : `${matches.length} matching entries`}>
              {matches.length > 1 && "Latest match · "}Entry #{latest.id} · {formatLocalDateTime(latest.entry_date)}. Verify the time and work note before recording again.
            </Alert>
            : <Alert role="presentation" density="compact" title="No match found">
              {recent.data?.hasMore ? `Only your latest ${limit} entries on this ticket were checked.` : "No entry on this ticket matches your draft."} The save may still be processing.
            </Alert>}
        </div>
        <Button size="sm" variant="secondary" onClick={checkAgain} disabled={recent.isFetching || recent.isPaused}>Check again</Button>
      </div>
    </Dialog>
  );
}
