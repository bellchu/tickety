"use client";

import { useId, type RefObject } from "react";
import { Alert, Button } from "@/components/ui";
import { formatDuration } from "@/lib/time-entry";
import type { Ticket, TimeEntry } from "@/lib/types";

interface TimeReportFilterProps {
  selectRef: RefObject<HTMLSelectElement | null>;
  recorded?: Pick<TimeEntry, "id" | "ticket_id" | "minutes">;
  onDismiss: () => void;
  value: string;
  tickets: Ticket[];
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  retrying: boolean;
  onChange: (ticketId: string) => void;
  onRetry: () => void;
}

function focusConfirmation(element: HTMLDivElement | null) {
  element?.focus();
}

export function TimeReportFilter({
  selectRef, recorded, onDismiss, value, tickets, hasMore, loading, failed, retrying, onChange, onRetry,
}: TimeReportFilterProps) {
  const statusId = useId();
  const selected = tickets.find(ticket => ticket.id === value);
  const outsideFilter = recorded && value && value !== recorded.ticket_id;
  const retry = () => {
    selectRef.current?.focus();
    onRetry();
  };

  return (
    <div className="space-y-3">
      {recorded && (
        <Alert
          variant="success"
          ref={focusConfirmation}
          tabIndex={-1}
          density="compact"
          title={<>Recorded {formatDuration(recorded.minutes)} on <bdi>{recorded.ticket_id}</bdi> · Entry #{recorded.id}</>}
          action={<div className="flex flex-wrap gap-1">
            {outsideFilter && <Button size="sm" variant="secondary" onClick={() => onChange(recorded.ticket_id)}>Show ticket</Button>}
            <Button size="sm" variant="ghost" onClick={() => {
              onDismiss();
              selectRef.current?.focus();
            }}>Dismiss</Button>
          </div>}
        >
          {outsideFilter && "This entry is outside the current filter."}
        </Alert>
      )}
      <div className="flex flex-col gap-2 rounded-xl border border-linen-400 bg-linen-50 p-3 shadow-sm sm:flex-row sm:items-center sm:gap-4 sm:px-4">
        <label className="block min-w-0 sm:w-72 sm:shrink-0 sm:self-start">
          <span className="mb-1.5 block text-xs font-medium text-ink-600">Filter by ticket</span>
          <select
            ref={selectRef}
            className="input-base w-full scroll-mt-28 lg:scroll-mt-12"
            value={value}
            onChange={event => onChange(event.target.value)}
            aria-describedby={statusId}
            aria-busy={loading}
          >
            <option value="">All tickets</option>
            {value && !selected && <option value={value}>Ticket {value}</option>}
            {tickets.map(item => <option key={item.id} value={item.id}>{item.id} · {item.subject}</option>)}
          </select>
        </label>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <p id={statusId} role="status" className="min-w-0 flex-1 basis-40 text-xs leading-5 text-ink-500 [overflow-wrap:anywhere]">
            {value ? <>
              Totals and entries for <bdi className="font-semibold text-ink-700">{value}</bdi>
              {selected ? <> · <bdi>{selected.subject}</bdi></>
                : !failed && !loading && <span className="block">This ticket is outside the recent list.</span>}
            </> : loading ? "Loading ticket choices…"
              : hasMore ? "All tickets included. Choose from the 100 most recently updated tickets or filter from a recorded entry."
              : "Totals and entries include all tickets."}
          </p>
          {value && <Button size="sm" variant="secondary" onClick={() => onChange("")}>Clear ticket filter</Button>}
        </div>
      </div>
      {failed && (
        <Alert variant="warning" title="Recent tickets unavailable" action={<Button size="sm" variant="secondary" onClick={retry} pending={retrying} pendingLabel="Retrying…">Retry tickets</Button>}>
          The current report filter is unchanged.
        </Alert>
      )}
    </div>
  );
}
