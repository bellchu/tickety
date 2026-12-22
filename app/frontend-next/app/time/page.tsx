"use client";

import { useId, useRef, useState } from "react";
import { useDebounce } from "use-debounce";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock3, Plus, Ticket as TicketIcon, Timer } from "lucide-react";
import { Alert, Button, DataListCard, DataTable, DataTableViewport, Dialog, EmptyState, ErrorState, ListText, Skeleton } from "@/components/ui";
import { TimeSaveReview } from "@/components/time/TimeSaveReview";
import { TimeReportFilter } from "@/components/time/TimeReportFilter";
import { SearchField } from "@/components/ui/SearchField";
import { api, APIError } from "@/lib/api";
import { ticketSearchState } from "@/lib/ticket-search";
import { formatDuration, matchesTimeEntry, refreshTimeReports, timeEntryDraft, timeEntryPageKey, timeReportKey, type TimeEntryInput } from "@/lib/time-entry";
import { formatLocalDateTime, resolvedLocalTimeZone } from "@/lib/date-time";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";

const TIME_ENTRY_PAGE_SIZE = 25;

function rejectedTimeEntry(error: unknown) {
  return error instanceof APIError && error.status >= 400 && error.status < 500 && error.status !== 408;
}

function focusRejection(element: HTMLDivElement | null) {
  element?.focus();
}

function formatDate(value: string | null) {
  return formatLocalDateTime(value, { dateStyle: "medium" });
}

export default function TimePage() {
  const queryClient = useQueryClient();
  const [ticketFilter, setTicketFilter] = useState("");
  const [entryOffset, setEntryOffset] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const summaryRef = useRef<HTMLElement>(null);
  const entriesRef = useRef<HTMLElement>(null);
  const localTimeZone = resolvedLocalTimeZone();
  const meQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const role = (meQuery.data?.role || "").toLowerCase();
  const selfUserId = role === "admin" || role === "supervisor" ? meQuery.data?.id : undefined;
  const reportScope = { ticketId: ticketFilter || undefined, userId: selfUserId };
  const summaryQuery = useQuery({
    queryKey: [...timeReportKey(ticketFilter), "summary", selfUserId, localTimeZone],
    queryFn: () => api.getTimeSummary(localTimeZone, reportScope),
    enabled: meQuery.isSuccess,
  });
  const entriesQuery = useQuery({
    queryKey: timeEntryPageKey(ticketFilter, selfUserId, TIME_ENTRY_PAGE_SIZE, entryOffset),
    queryFn: () => api.getTimeEntries({
      ...reportScope,
      limit: TIME_ENTRY_PAGE_SIZE,
      offset: entryOffset,
    }),
    enabled: meQuery.isSuccess,
  });
  const ticketsQuery = useQuery({
    queryKey: ["tickets", "time-picker"],
    queryFn: ({ signal }) => api.getTicketsPage({ sort: "updated", limit: 100, signal }),
  });
  const author = meQuery.data?.id;
  const createMutation = useMutation({
    retry: false,
    mutationFn: async (input: TimeEntryInput) => {
      if (!author) throw new Error("Session unavailable");
      const receipt = await api.createTimeEntry(input.ticketId, input.description, input.minutes);
      if (!matchesTimeEntry(receipt, input, author)) throw new Error("Save not confirmed");
      return receipt;
    },
    onError: (error, input) => {
      if (!rejectedTimeEntry(error)) void refreshTimeReports(queryClient, input.ticketId);
    },
    onSuccess: entry => {
      void refreshTimeReports(queryClient, entry.ticket_id);
      if (!ticketFilter || ticketFilter === entry.ticket_id) setEntryOffset(0);
      setFormOpen(false);
    },
  });
  const closeForm = () => {
    createMutation.reset();
    setFormOpen(false);
  };
  const openForm = () => {
    createMutation.reset();
    setFormOpen(true);
  };
  const retrySummary = () => {
    summaryRef.current?.focus();
    void summaryQuery.refetch();
  };
  const retryEntries = () => {
    entriesRef.current?.focus();
    void entriesQuery.refetch();
  };
  const entries = entriesQuery.data?.entries ?? [];
  const entryPageLimit = entriesQuery.data?.limit ?? TIME_ENTRY_PAGE_SIZE;
  const entryPageOffset = entriesQuery.data?.offset ?? entryOffset;
  const firstEntry = entries.length > 0 ? entryPageOffset + 1 : 0;
  const lastEntry = entryPageOffset + entries.length;
  const entryPage = Math.floor(entryPageOffset / entryPageLimit) + 1;
  const average = summaryQuery.data?.average_hours_per_ticket;
  const summaryTicketCount = summaryQuery.data?.ticket_count ?? 0;

  return (
    <PageFrame>
      <PageHeader eyebrow="Work accounting" icon={<Clock3 className="h-4 w-4" />} title="My time" description="Log work and review your time by ticket." actions={<Button leadingIcon={<Plus className="h-4 w-4" />} onClick={openForm} disabled={!author}>Log time</Button>} />

      <TimeReportFilter
        recorded={createMutation.data}
        onDismiss={createMutation.reset}
        value={ticketFilter}
        tickets={ticketsQuery.data?.tickets ?? []}
        hasMore={Boolean(ticketsQuery.data?.hasMore)}
        loading={ticketsQuery.isLoading}
        failed={ticketsQuery.isError}
        retrying={ticketsQuery.isFetching}
        onChange={ticketId => { setTicketFilter(ticketId); setEntryOffset(0); }}
        onRetry={() => void ticketsQuery.refetch()}
      />

      <section ref={summaryRef} tabIndex={-1} aria-label="Time summary" aria-busy={summaryQuery.isFetching}>
        {summaryQuery.isError ? (
          <Alert
            variant="warning"
            density="compact"
            title="Summary unavailable"
            action={<Button size="sm" variant="secondary" pending={summaryQuery.isFetching} pendingLabel="Retrying…" onClick={retrySummary}>Retry summary</Button>}
          >
            Retry to load the latest totals for this filter.
          </Alert>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Total recorded" value={summaryQuery.data ? `${summaryQuery.data.total_hours.toFixed(1)}h` : "—"} detail={ticketFilter ? "Time on the selected ticket" : "Time across all tickets"} loading={summaryQuery.isLoading} icon={<Timer className="h-4 w-4" />} />
            <Metric label="Today" value={summaryQuery.data ? `${summaryQuery.data.today_hours.toFixed(1)}h` : "—"} detail="Recorded during your local day" loading={summaryQuery.isLoading} icon={<Clock3 className="h-4 w-4" />} />
            <Metric label="Average per ticket" value={average == null ? "—" : `${average.toFixed(1)}h`} detail={summaryTicketCount ? `Based on ${summaryTicketCount} ticket${summaryTicketCount === 1 ? "" : "s"} in this scope` : "No ticket activity in this view"} loading={summaryQuery.isLoading} icon={<TicketIcon className="h-4 w-4" />} />
          </div>
        )}
      </section>

      <section ref={entriesRef} tabIndex={-1} aria-label="Recorded entries" aria-busy={entriesQuery.isFetching} className="overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm">
        <div className="border-b border-linen-400 p-4">
          <h2 className="text-sm font-semibold text-ink-700">Recorded entries</h2>
          <p className="mt-1 text-xs text-ink-500">
            {entriesQuery.isLoading ? "Loading current page…" : entriesQuery.isError ? "Current page unavailable"
              : entries.length ? `Showing ${firstEntry}–${lastEntry}${entriesQuery.data?.hasMore ? " · More available" : ""}`
              : "No entries in the current view"}
          </p>
        </div>
        {entriesQuery.isLoading ? <div className="space-y-3 p-5" aria-label="Loading time entries">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div> : entriesQuery.isError ? <ErrorState className="m-5" title="Time entries could not be loaded" description="The current filter was preserved. Try the request again." onRetry={retryEntries} retrying={entriesQuery.isFetching} /> : entries.length === 0 ? <EmptyState className="m-5" icon={<Clock3 className="h-5 w-5" />} title={ticketFilter ? "No time recorded for this ticket" : "No time entries yet"} description={ticketFilter ? "Select another ticket or add the first entry for this work item." : "Log work as it happens to keep reporting accurate."} action={<Button onClick={openForm} disabled={!author}>Log time</Button>} /> : <>
          <div className="grid gap-3 bg-linen-100/60 p-3 md:hidden">{entries.map((entry) => <DataListCard key={entry.id}><div className="flex min-w-0 items-start justify-between gap-4"><div className="min-w-0 flex-1"><ListText text={entry.description} lines={3} className="text-sm font-semibold leading-5 text-ink-700" /><ListText text={`Ticket ${entry.ticket_id.slice(0, 8)} · ${entry.user_name || entry.user_id}`} lines={2} className="mt-1 text-xs text-ink-500" /></div><span className="shrink-0 text-sm font-semibold tabular-nums text-ink-700">{formatDuration(entry.minutes)}</span></div><p className="mt-3 border-t border-linen-300 pt-3 text-xs text-ink-400">{formatDate(entry.entry_date)}</p></DataListCard>)}</div>
          <DataTableViewport label="Recorded time entries" className="hidden md:block"><DataTable className="min-w-[640px]"><colgroup><col className="w-[46%]" /><col className="w-[24%]" /><col className="w-[14%]" /><col className="w-[16%]" /></colgroup><thead className="bg-linen-100 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-400"><tr><th scope="col" className="px-5 py-3">Work item</th><th scope="col" className="px-4 py-3">Contributor</th><th scope="col" className="px-4 py-3 text-right">Duration</th><th scope="col" className="px-5 py-3">Date</th></tr></thead><tbody className="divide-y divide-linen-300">{entries.map((entry) => <tr key={entry.id} className="hover:bg-linen-100"><td className="px-5 py-4"><ListText text={entry.description} lines={2} className="font-medium leading-5 text-ink-700" /><span className="mt-1 block font-mono text-[11px] font-semibold text-ink-400">Ticket {entry.ticket_id.slice(0, 8)}</span></td><td className="px-4 py-4"><ListText text={entry.user_name || entry.user_id} lines={2} className="text-xs text-ink-500" /></td><td className="px-4 py-4 text-right font-semibold tabular-nums text-ink-700">{formatDuration(entry.minutes)}</td><td className="px-5 py-4 text-xs text-ink-500">{formatDate(entry.entry_date)}</td></tr>)}</tbody></DataTable></DataTableViewport>
          <nav aria-label="Time entry pagination" className="flex flex-col gap-3 border-t border-linen-400 bg-linen-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-ink-500">Showing <span className="font-semibold text-ink-700">{firstEntry}–{lastEntry}</span> · page {entryPage}</p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={entryPageOffset === 0 || entriesQuery.isFetching} onClick={() => setEntryOffset(Math.max(0, entryPageOffset - entryPageLimit))} leadingIcon={<ChevronLeft className="h-3.5 w-3.5" />}>Previous</Button>
              <Button type="button" variant="secondary" size="sm" disabled={!entriesQuery.data?.hasMore || entriesQuery.isFetching} onClick={() => setEntryOffset(entryPageOffset + entryPageLimit)} trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}>Next</Button>
            </div>
          </nav>
        </>}
      </section>
      {formOpen && author && <LogTimeDialog
        onClose={closeForm}
        onSubmit={createMutation.mutate}
        pending={createMutation.isPending}
        error={createMutation.error}
        review={createMutation.isError && !rejectedTimeEntry(createMutation.error) && (
          <TimeSaveReview
            draft={createMutation.variables}
            author={author}
            reportUserId={selfUserId}
            limit={TIME_ENTRY_PAGE_SIZE}
            onEdit={createMutation.reset}
            onDiscard={closeForm}
          />
        )}
      />}
    </PageFrame>
  );
}

function Metric({ label, value, detail, icon, loading }: { label: string; value: string; detail: string; icon: React.ReactNode; loading: boolean }) {
  return (
    <div className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-xl border border-linen-400 bg-linen-50 p-3 shadow-sm sm:block sm:rounded-2xl sm:p-5">
      <div className="flex min-w-0 items-center gap-2 sm:justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-500">{label}</p>
        <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg bg-linen-200 text-ink-500 sm:grid">{icon}</span>
      </div>
      {loading ? <>
        <Skeleton className="row-span-2 h-7 w-16 sm:mt-4 sm:h-8 sm:w-20" />
        <Skeleton className="h-3 w-full max-w-40 sm:mt-3" />
      </> : <>
        <p className="row-span-2 min-w-0 text-2xl font-semibold tracking-[-0.04em] tabular-nums text-ink-700 [overflow-wrap:anywhere] sm:mt-4 sm:text-3xl">{value}</p>
        <p className="min-w-0 text-xs text-ink-500 sm:mt-3 sm:leading-5">{detail}</p>
      </>}
    </div>
  );
}

interface LogTimeDialogProps {
  review: React.ReactNode;
  onClose: () => void;
  onSubmit: (entry: TimeEntryInput) => void;
  pending: boolean;
  error: Error | null;
}

function LogTimeDialog({ review, onClose, onSubmit, pending, error }: LogTimeDialogProps) {
  const [ticketId, setTicketId] = useState("");
  const [ticketSearch, setTicketSearch] = useState("");
  const [description, setDescription] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const noteErrorId = useId();
  const durationId = useId();
  const [appliedSearch] = useDebounce(ticketSearch.trim(), 300);
  const search = ticketSearchState(ticketSearch, appliedSearch);
  const ticketQuery = useQuery({
    queryKey: ["tickets", "time-log-search", appliedSearch],
    queryFn: ({ signal }) => api.getTicketsPage({
      search: appliedSearch || undefined, sort: "updated", limit: 25, signal,
    }),
    enabled: !review && search.ready,
  });
  const page = search.ready && ticketQuery.isSuccess ? ticketQuery.data : undefined;
  const tickets = page?.tickets ?? [];
  const lookupFailed = search.ready && ticketQuery.isError;
  const searching = !search.error && (!search.ready || ticketQuery.isFetching);
  const prompt = search.error ? "Check your search"
    : searching ? "Searching tickets…"
    : lookupFailed ? "Tickets unavailable"
    : tickets.length ? "Select a ticket" : "No tickets found";
  const { ticket, entry, totalMinutes, durationError, invalidHours, invalidMinutes, noteError } = timeEntryDraft({
    tickets, ticketId, description, hours, minutes,
    ready: !pending && !searching,
  });
  const invalidTotal = Boolean(durationError && !invalidHours && !invalidMinutes);
  if (review) return review;

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Log time"
      dismissible={!pending}
      closeOnBackdrop={!pending}
      footer={<div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button onClick={() => { if (entry) onSubmit(entry); }} pending={pending} pendingLabel="Recording…" disabled={!entry}>Record time</Button>
      </div>}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-2 sm:space-y-4">
        {error && <Alert ref={focusRejection} tabIndex={-1} density="compact" variant="danger" title="Time entry rejected">{error.message}</Alert>}
        <SearchField
          label="Find ticket"
          showLabel
          clearLabel="Clear ticket search"
          placeholder="Subject or requester"
          value={ticketSearch}
          error={search.error}
          onChange={value => { setTicketId(""); setTicketSearch(value); }}
        />
        {lookupFailed && (
          <Alert variant="danger" title="Tickets unavailable" action={<Button size="sm" variant="ghost" onClick={() => void ticketQuery.refetch()} pending={ticketQuery.isFetching} pendingLabel="Retrying…">Retry tickets</Button>}>
            Try another search or retry this one.
          </Alert>
        )}
        <div>
          <label className="block">
            <span className="text-sm font-medium text-ink-700">Ticket <span className="text-semantic-danger" aria-hidden="true">*</span></span>
            <select className="input-base mt-1 w-full" required value={ticket?.id ?? ""} disabled={!tickets.length || searching} onChange={event => setTicketId(event.target.value)}>
              <option value="">{prompt}</option>
              {tickets.map(item => <option key={item.id} value={item.id}>{item.id} · {item.subject}</option>)}
            </select>
          </label>
          <p role="status" className="mt-1 text-xs text-ink-500 empty:mt-0 [overflow-wrap:anywhere]">
            {searching ? prompt
              : ticket ? ""
              : page?.hasMore ? "Showing the first 25 matches."
              : page ? `${tickets.length} ${tickets.length === 1 ? "ticket" : "tickets"} found` : ""}
          </p>
        </div>
        <div>
          <label className="block">
            <span className="text-sm font-medium text-ink-700">Work note <span className="text-semantic-danger" aria-hidden="true">*</span></span>
            <textarea
              className="input-base mt-1 block w-full resize-y sm:min-h-24"
              rows={2}
              required
              aria-invalid={Boolean(noteError)}
              aria-describedby={noteError ? noteErrorId : undefined}
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="Describe the work completed"
            />
          </label>
          {noteError && <p id={noteErrorId} role="alert" className="mt-1 text-xs text-semantic-danger">{noteError}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-ink-700">
            Hours
            <input className="input-base mt-1 w-full" inputMode="numeric" placeholder="0" aria-describedby={durationId} aria-invalid={invalidHours || invalidTotal} value={hours} onChange={event => setHours(event.target.value)} />
          </label>
          <label className="text-sm font-medium text-ink-700">
            Minutes
            <input className="input-base mt-1 w-full" inputMode="numeric" placeholder="0" aria-describedby={durationId} aria-invalid={invalidMinutes || invalidTotal} value={minutes} onChange={event => setMinutes(event.target.value)} />
          </label>
        </div>
        <div id={durationId} className="rounded-lg bg-linen-200 px-3 py-2 text-sm text-ink-600 [overflow-wrap:anywhere]" aria-live="polite" aria-atomic="true">
          {durationError ? <span className="font-medium text-semantic-danger">{durationError}</span>
            : ticket && totalMinutes ? <><strong className="text-ink-700">{formatDuration(totalMinutes)}</strong> on <bdi>{ticket.id}</bdi> · <bdi>{ticket.subject}</bdi></>
            : <>Total duration: <strong className="text-ink-700">{totalMinutes ? formatDuration(totalMinutes) : "Not set"}</strong></>}
        </div>
      </fieldset>
    </Dialog>
  );
}
