import type { QueryClient } from "@tanstack/react-query";
import type { Ticket, TimeEntry, TimeSummary } from "./types";

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder}m`;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function summaryDuration(minutes: number | undefined, roundedHours: number) {
  if (minutes == null) {
    if (!roundedHours) return { text: "<0.1h", spoken: "Less than 0.1 hours" };
    const value = roundedHours.toFixed(1);
    return { text: `≈${value}h`, spoken: `About ${value} ${roundedHours === 1 ? "hour" : "hours"}` };
  }
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  const duration = [
    hours && `${hours} ${hours === 1 ? "hour" : "hours"}`,
    (rest || !hours) && `${rest} ${rest === 1 ? "minute" : "minutes"}`,
  ].filter(Boolean).join(" ");
  return {
    text: `${rounded === minutes ? "" : "≈"}${formatDuration(rounded)}`,
    spoken: `${rounded === minutes ? "" : "About "}${duration}`,
  };
}

export function timeSummaryMetrics(summary: TimeSummary) {
  const { ticket_count: count, total_minutes: total, today_minutes: today } = summary;
  return {
    total: summaryDuration(count ? total : 0, summary.total_hours),
    today: summaryDuration(count ? today : 0, summary.today_hours),
    average: count
      ? summaryDuration(total == null ? undefined : total / count, summary.average_hours_per_ticket)
      : { text: "—", spoken: "No average" },
  };
}

export function timeReportKey(ticketId: string) {
  return ["timeReport", ticketId] as const;
}

export function refreshTimeReports(client: QueryClient, ticketId: string) {
  return Promise.all(["", ticketId].map(id => client.resetQueries({ queryKey: timeReportKey(id) })));
}

interface TimeEntryDraft {
  tickets: Ticket[];
  ticketId: string;
  description: string;
  hours: string;
  minutes: string;
  ready: boolean;
}

export function timeEntryDraft({ tickets, ticketId, description, hours, minutes, ready }: TimeEntryDraft) {
  const ticket = tickets.find(item => item.id === ticketId);
  const note = description.trim();
  const noteError = description && !note ? "Enter a work note."
    : note.includes("\0") ? "Remove the null character."
    : Array.from(note).length > 10_000 ? "Use 10,000 characters or fewer."
    : undefined;

  const invalidHours = !/^\d*$/.test(hours) || Number(hours) > 24;
  const invalidMinutes = !/^\d*$/.test(minutes) || Number(minutes) > 59;
  const total = Number(hours) * 60 + Number(minutes);
  const durationError = invalidHours ? "Enter whole hours from 0 to 24."
    : invalidMinutes ? "Enter whole minutes from 0 to 59."
    : total > 1_440 ? "Record up to 24 hours per entry."
    : (hours || minutes) && !total ? "Enter at least 1 minute."
    : undefined;
  const totalMinutes = durationError || !total ? null : total;
  const entry = ready && ticket && note && !noteError && totalMinutes
    ? { ticketId: ticket.id, description: note, minutes: totalMinutes }
    : null;
  return { ticket, noteError, durationError, invalidHours, invalidMinutes, totalMinutes, entry };
}

export type TimeEntryInput = NonNullable<ReturnType<typeof timeEntryDraft>["entry"]>;

export function matchesTimeEntry(entry: TimeEntry, input: TimeEntryInput, author: string) {
  return Number.isSafeInteger(entry?.id) && entry.id > 0
    && entry.user_id === author
    && entry.ticket_id === input.ticketId
    && entry.description === input.description
    && entry.minutes === input.minutes;
}

export function timeEntryPageKey(ticketId: string, userId: string | undefined, limit: number, offset: number) {
  return [...timeReportKey(ticketId), "entries", userId, limit, offset] as const;
}

interface TimeEntryPageState {
  offset: number;
  limit: number;
  count: number;
  hasMore: boolean;
  pending: boolean;
  paused: boolean;
  failed: boolean;
}

export function timeEntryPagination({ offset, limit, count, hasMore, pending, paused, failed }: TimeEntryPageState) {
  const page = Math.floor(offset / limit) + 1;
  const previous = offset > 0 ? Math.max(0, offset - limit) : null;
  const state = paused ? "paused" : failed ? "failed" : pending ? "loading"
    : count ? "ready" : previous === null ? "empty" : "pastEnd";
  const next = state === "ready" && hasMore ? offset + limit : null;
  const range = count === 1 ? String(offset + 1) : `${offset + 1}–${offset + count}`;
  const status = state === "loading" ? `Loading page ${page}…`
    : state === "paused" ? `Waiting for a connection to load page ${page}`
    : state === "failed" ? `Page ${page} unavailable`
    : state === "pastEnd" ? `No entries on page ${page}`
    : state === "empty" ? "No entries in the current view"
    : `Page ${page} · Showing ${range}${hasMore ? " · More available" : ""}`;
  return { state, page, previous, next, status, range: state === "ready" ? range : null };
}
