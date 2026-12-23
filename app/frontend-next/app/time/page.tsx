"use client";

import { useId, useRef, useState } from "react";
import { useDebounce } from "use-debounce";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock3, Plus, Ticket as TicketIcon, Timer } from "lucide-react";
import { Alert, Button, Dialog, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { TimeEntryList } from "@/components/time/TimeEntryList";
import { TimeEntryActions } from "@/components/time/TimeEntryActions";
import { TimeSaveReview } from "@/components/time/TimeSaveReview";
import { TimeReportFilter } from "@/components/time/TimeReportFilter";
import { SearchField } from "@/components/ui/SearchField";
import { api, APIError } from "@/lib/api";
import { ticketSearchState } from "@/lib/ticket-search";
import { formatDuration, matchesTimeEntry, refreshTimeReports, timeEntryDraft, timeEntryPageKey, timeEntryPagination, timeReportKey, timeSummaryMetrics, type TimeEntryInput } from "@/lib/time-entry";
import { resolvedLocalTimeZone } from "@/lib/date-time";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";

const TIME_ENTRY_PAGE_SIZE = 25;

function rejectedTimeEntry(error: unknown) {
  return error instanceof APIError && error.status >= 400 && error.status < 500 && error.status !== 408;
}

function focusRejection(element: HTMLDivElement | null) {
  element?.focus();
}

export default function TimePage() {
  const queryClient = useQueryClient();
  const [ticketFilter, setTicketFilter] = useState("");
  const [entryOffset, setEntryOffset] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const ticketSelect = useRef<HTMLSelectElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const entriesHeading = useRef<HTMLHeadingElement>(null);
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
    networkMode: "always",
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
  const changeTicket = (ticketId: string) => {
    setTicketFilter(ticketId);
    setEntryOffset(0);
    ticketSelect.current?.focus({ preventScroll: true });
    ticketSelect.current?.scrollIntoView({ block: "nearest" });
  };
  const retrySummary = () => {
    summaryRef.current?.focus();
    void summaryQuery.refetch();
  };
  const focusEntries = () => {
    entriesHeading.current?.focus({ preventScroll: true });
    entriesHeading.current?.scrollIntoView({ block: "start" });
  };
  const changePage = (offset: number | null) => {
    if (offset === null) return;
    focusEntries();
    setEntryOffset(offset);
  };
  const retryEntries = () => {
    focusEntries();
    void entriesQuery.refetch();
  };
  const entries = entriesQuery.data?.entries ?? [];
  const pagination = timeEntryPagination({
    offset: entriesQuery.data?.offset ?? entryOffset,
    limit: entriesQuery.data?.limit ?? TIME_ENTRY_PAGE_SIZE,
    count: entries.length,
    hasMore: Boolean(entriesQuery.data?.hasMore),
    pending: entriesQuery.isPending,
    paused: entriesQuery.isPaused,
    failed: entriesQuery.isError,
  });
  const hasPagination = pagination.previous !== null || pagination.next !== null;
  const metrics = summaryQuery.data && timeSummaryMetrics(summaryQuery.data);
  const summaryTicketCount = summaryQuery.data?.ticket_count ?? 0;

  return (
    <PageFrame>
      <PageHeader eyebrow="Work accounting" icon={<Clock3 className="h-4 w-4" />} title="My time" description="Log work and review your time by ticket." actions={<Button leadingIcon={<Plus className="h-4 w-4" />} onClick={openForm} disabled={!author}>Log time</Button>} />

      <TimeReportFilter
        selectRef={ticketSelect}
        recorded={createMutation.data}
        onDismiss={createMutation.reset}
        value={ticketFilter}
        tickets={ticketsQuery.data?.tickets ?? []}
        hasMore={Boolean(ticketsQuery.data?.hasMore)}
        loading={ticketsQuery.isLoading}
        failed={ticketsQuery.isError}
        retrying={ticketsQuery.isFetching}
        onChange={changeTicket}
        onRetry={() => void ticketsQuery.refetch()}
      />

      <section ref={summaryRef} tabIndex={-1} aria-label="Time summary" aria-busy={summaryQuery.isFetching}>
        {summaryQuery.isPaused ? (
          <Alert density="compact" title="Time summary offline">
            Totals will load when you reconnect.
          </Alert>
        ) : summaryQuery.isError ? (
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
            <Metric
              label="Total recorded"
              value={metrics?.total}
              detail={ticketFilter ? "Time on the selected ticket" : "Time across all tickets"}
              loading={summaryQuery.isLoading}
              icon={<Timer className="h-4 w-4" />}
            />
            <Metric
              label="Today"
              value={metrics?.today}
              detail="Recorded during your local day"
              loading={summaryQuery.isLoading}
              icon={<Clock3 className="h-4 w-4" />}
            />
            <Metric
              label="Average per ticket"
              value={metrics?.average}
              detail={summaryTicketCount ? `Based on ${summaryTicketCount} ticket${summaryTicketCount === 1 ? "" : "s"}` : "No ticket activity in this view"}
              loading={summaryQuery.isLoading}
              icon={<TicketIcon className="h-4 w-4" />}
            />
          </div>
        )}
      </section>

      <section aria-label="Recorded entries" aria-busy={entriesQuery.isFetching} className="overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm">
        <div className="border-b border-linen-400 p-4">
          <h2 ref={entriesHeading} tabIndex={-1} className="w-fit scroll-mt-24 rounded text-sm font-semibold text-ink-700 lg:scroll-mt-8">Recorded entries</h2>
          <p role="status" aria-atomic="true" className="mt-2 text-xs text-ink-500">{pagination.status}</p>
          {hasPagination && !ticketFilter && pagination.state === "ready" && (
            <a
              href="#time-pagination"
              className="sr-only scroll-mt-24 rounded text-sm font-semibold text-clay-700 underline underline-offset-2 focus:not-sr-only focus:mt-2 focus:block focus:w-fit"
            >Skip to page controls</a>
          )}
        </div>
        {pagination.state === "loading" && (
          <div className="space-y-3 p-5" aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}
          </div>
        )}
        {pagination.state === "paused" && (
          <EmptyState className="m-3" density="compact" title="You’re offline" description="This page will load when you reconnect." />
        )}
        {pagination.state === "failed" && (
          <ErrorState
            className="m-3"
            density="compact"
            title="Time entries could not be loaded"
            description="Your ticket filter is unchanged."
            onRetry={retryEntries}
            retrying={entriesQuery.isFetching}
          />
        )}
        {pagination.state === "pastEnd" && (
          <EmptyState className="m-3" density="compact" title="End of recorded entries" description="Go back to review earlier pages." />
        )}
        {pagination.state === "empty" && (
          <EmptyState
            className="m-5"
            icon={<Clock3 className="h-5 w-5" />}
            title={ticketFilter ? "No time recorded for this ticket" : "No time entries yet"}
            description={ticketFilter ? "Select another ticket or add the first entry for this work item." : "Log work as it happens to keep reporting accurate."}
            action={<Button onClick={openForm} disabled={!author}>Log time</Button>}
          />
        )}
        {pagination.state === "ready" && <TimeEntryList entries={entries} onFilter={ticketFilter ? undefined : changeTicket} />}
        {hasPagination && (
          <nav id="time-pagination" tabIndex={-1} aria-label="Time entry pagination" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3 border-t border-linen-400 bg-linen-100 px-4 py-3">
            <p className="text-xs font-medium tabular-nums text-ink-600">Page {pagination.page}{pagination.range && ` · ${pagination.range}`}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.previous === null}
                onClick={() => changePage(pagination.previous)}
                leadingIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              >Previous</Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.next === null || entriesQuery.isFetching}
                onClick={() => changePage(pagination.next)}
                trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}
              >Next</Button>
            </div>
          </nav>
        )}
      </section>
      {formOpen && author && <LogTimeDialog
        initialTicketId={ticketFilter}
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

interface MetricProps {
  label: string;
  value?: { text: string; spoken: string };
  detail: string;
  icon: React.ReactNode;
  loading: boolean;
}

function Metric({ label, value, detail, icon, loading }: MetricProps) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_fit-content(55%)] items-center gap-x-2 gap-y-1 rounded-xl border border-linen-400 bg-linen-50 p-3 shadow-sm sm:block sm:rounded-2xl sm:p-5">
      <div className="flex min-w-0 items-center gap-2 sm:justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-500">{label}</p>
        <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg bg-linen-200 text-ink-500 sm:grid">{icon}</span>
      </div>
      {loading ? <>
        <Skeleton className="row-span-2 h-7 w-16 sm:mt-4 sm:h-8 sm:w-20" />
        <Skeleton className="h-3 w-full max-w-40 sm:mt-3" />
      </> : <>
        <p className="row-span-2 min-w-0 text-right text-2xl font-semibold tracking-[-0.04em] tabular-nums text-ink-700 [overflow-wrap:anywhere] sm:mt-4 sm:text-left sm:text-3xl">
          <span aria-hidden="true">{value?.text ?? "—"}</span>
          <span className="sr-only">{value?.spoken ?? "Unavailable"}</span>
        </p>
        <p className="min-w-0 text-xs text-ink-500 sm:mt-3 sm:leading-5">{detail}</p>
      </>}
    </div>
  );
}

interface LogTimeDialogProps {
  initialTicketId: string;
  review: React.ReactNode;
  onClose: () => void;
  onSubmit: (entry: TimeEntryInput) => void;
  pending: boolean;
  error: Error | null;
}

function LogTimeDialog({ initialTicketId, review, onClose, onSubmit, pending, error }: LogTimeDialogProps) {
  const [ticketId, setTicketId] = useState(initialTicketId);
  const [ticketSearch, setTicketSearch] = useState(initialTicketId);
  const [description, setDescription] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const noteErrorId = useId();
  const durationId = useId();
  const [appliedSearch] = useDebounce(ticketSearch.trim(), 300);
  const search = ticketSearchState(ticketSearch, appliedSearch, 255);
  const ticketQuery = useQuery({
    queryKey: ["tickets", "time-log-search", appliedSearch],
    queryFn: ({ signal }) => api.getTicketsPage({
      search: appliedSearch || undefined, sort: "updated", limit: 25, signal,
    }),
    enabled: !review && search.ready,
  });
  const page = search.ready && ticketQuery.isSuccess ? ticketQuery.data : undefined;
  const tickets = page?.tickets ?? [];
  const waitingForTickets = search.ready && ticketQuery.isPaused && !page;
  const lookupFailed = search.ready && !waitingForTickets && ticketQuery.isError;
  const searching = !search.error && (!search.ready || ticketQuery.isFetching);
  const prompt = search.error ? "Check your search"
    : waitingForTickets ? "Reconnect to load tickets"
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
      footer={<TimeEntryActions entry={entry} pending={pending} onClose={onClose} onSubmit={onSubmit} />}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-2 sm:space-y-4">
        {error && <Alert ref={focusRejection} tabIndex={-1} density="compact" variant="danger" title="Time entry rejected">{error.message}</Alert>}
        <SearchField
          label="Find ticket"
          showLabel
          clearLabel="Clear ticket search"
          placeholder="ID, subject or requester"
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
            {searching || waitingForTickets ? prompt
              : ticket ? ""
              : ticketId && page ? "The selected ticket is unavailable. Search for another ticket."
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
            : ticket ? <>
              {totalMinutes ? <><strong className="text-ink-700">{formatDuration(totalMinutes)}</strong> on </> : "Selected "}
              <bdi>{ticket.id}</bdi> · <bdi>{ticket.subject}</bdi>
            </>
            : <>Total duration: <strong className="text-ink-700">{totalMinutes ? formatDuration(totalMinutes) : "Not set"}</strong></>}
        </div>
      </fieldset>
    </Dialog>
  );
}
