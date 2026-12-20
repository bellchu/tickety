"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock3,
  Download,
  Gauge,
  Layers3,
  ListOrdered,
  Plus,
  RefreshCw,
  ServerCog,
  ShieldCheck,
  TicketIcon,
  UserRound,
} from "lucide-react";
import { NewTicketModal } from "@/components/ticket/NewTicketModal";
import { TicketPriorityIndicator } from "@/components/ticket/TicketPriorityIndicator";
import { TicketSentimentSubtitle } from "@/components/ticket/TicketSentimentSubtitle";
import { Alert, Badge, Button, EmptyState, ErrorState, ListText, Skeleton } from "@/components/ui";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";
import { api } from "@/lib/api";
import {
  canAccessProtectedIntelligence,
  canCreateTickets,
  isDemoContext,
} from "@/lib/auth";
import {
  deterministicQueueReason,
  formatQueueAge,
  isActiveTicket,
  selectDeterministicQueue,
} from "@/lib/dashboard";
import type { PrioritizedTicket, Ticket } from "@/lib/types";
import { cn, formatTimeAgo } from "@/lib/utils";
import {
  requesterEmail,
  requesterName,
  ticketCreatedAt,
  ticketLastCommunicationAt,
} from "@/lib/ticket-display";

const CLOSED_STATUSES = new Set(["canceled", "cancelled", "closed", "resolved", "completed"]);
const EMPTY_TICKETS: Ticket[] = [];

function formatRefreshedAt(value: number) {
  if (!value) return "Refreshing current data…";
  return `Refreshed ${new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value))}`;
}

function formatDurationHours(hours: number) {
  if (hours < 1) return "<1h";
  if (hours < 24) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
}

function ContextMetric({
  label,
  value,
  supporting,
  icon,
  tone = "neutral",
  loading = false,
}: {
  label: string;
  value: string | number;
  supporting: string;
  icon: React.ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger";
  loading?: boolean;
}) {
  const tones = {
    neutral: "bg-linen-200 text-ink-500",
    success: "bg-[var(--color-success-soft)] text-semantic-success",
    warning: "bg-[var(--color-warning-soft)] text-semantic-warning",
    danger: "bg-[var(--color-danger-soft)] text-semantic-danger",
  };

  return (
    <div className="min-w-0 p-4 sm:p-5 xl:p-4">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", tones[tone])} aria-hidden="true">{icon}</span>
        <p className="font-mono text-xs font-medium uppercase tracking-[0.09em] text-ink-600">{label}</p>
      </div>
      {loading ? (
        <><Skeleton className="mt-3 h-7 w-20" /><Skeleton className="mt-2 h-3 w-32 max-w-full" /></>
      ) : (
        <>
          <p className="mt-3 break-words text-2xl font-semibold tracking-[-0.035em] text-ink-700 tabular-nums [overflow-wrap:anywhere]">{value}</p>
          <p className="mt-1 text-xs leading-5 text-ink-600">{supporting}</p>
        </>
      )}
    </div>
  );
}

function statusVariant(status: string): "success" | "warning" | "info" | "neutral" {
  const normalized = status.trim().toLowerCase();
  if (CLOSED_STATUSES.has(normalized)) return "success";
  if (["escalated", "pending", "awaiting review"].includes(normalized)) return "warning";
  if (["new", "open", "in progress"].includes(normalized)) return "info";
  return "neutral";
}

function TicketStatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant={statusVariant(status)} dot className={cn("min-w-0 max-w-full [&>span:first-child]:shrink-0", className)} title={status}>
      <span className="whitespace-normal break-words [overflow-wrap:anywhere]">{status}</span>
    </Badge>
  );
}

function intelligenceQueueReason(item: PrioritizedTicket) {
  const factors = [
    `${item.priority} priority`,
    `${Math.round(item.escalation_risk)}% escalation risk`,
    `${formatDurationHours(item.age_hours)} old`,
  ];
  if (item.sentiment) factors.push(`${item.sentiment.toLowerCase()} sentiment`);
  return factors.join(" · ");
}

export default function DashboardPage() {
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportNotice, setExportNotice] = useState("");
  const authQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const canUseIntelligence = canAccessProtectedIntelligence(authQuery.data);
  const canCreateTicket = canCreateTickets(authQuery.data);
  const demoWorkspace = isDemoContext(authQuery.data);

  const ticketsQuery = useQuery({
    queryKey: ["tickets", "dashboard-queue"],
    queryFn: () => api.getTicketsPage({ sort: "queue", limit: 100 }),
  });
  const summaryQuery = useQuery({ queryKey: ["dashboard-summary"], queryFn: api.getDashboardSummary });
  const priorityQuery = useQuery({
    queryKey: ["intel-prioritize"],
    queryFn: api.getIntelPrioritize,
    retry: false,
    enabled: canUseIntelligence,
  });
  const slaQuery = useQuery({
    queryKey: ["intel-sla"],
    queryFn: api.getIntelSla,
    retry: false,
    enabled: canUseIntelligence,
  });
  const servicesQuery = useQuery({
    queryKey: ["services", "dashboard-summary"],
    queryFn: () => api.getServicesPage({ isActive: true, limit: 1 }),
    retry: false,
  });
  const serviceRequestsQuery = useQuery({
    queryKey: ["serviceRequests", "dashboard-summary"],
    queryFn: () => api.getServiceRequestsPage({ limit: 1 }),
    retry: false,
  });

  const tickets = ticketsQuery.data?.tickets ?? EMPTY_TICKETS;
  const activeTickets = useMemo(() => tickets.filter(isActiveTicket), [tickets]);

  // Never surface cached protected data after the capability is lost or a refresh fails.
  const priorityData = canUseIntelligence && !priorityQuery.isError ? priorityQuery.data : undefined;
  const slaData = canUseIntelligence && !slaQuery.isError ? slaQuery.data : undefined;
  const rankedTicketIds = (priorityData?.ranked ?? []).slice(0, 6).map((item) => item.ticket_id);
  const rankedTicketsQuery = useQuery({
    queryKey: ["dashboard-ranked-tickets", ...rankedTicketIds],
    queryFn: () => Promise.all(rankedTicketIds.map((ticketId) => api.getTicket(ticketId))),
    enabled: canUseIntelligence && rankedTicketIds.length > 0,
    retry: false,
  });
  const ticketById = useMemo(
    () => new Map(
      [...tickets, ...(rankedTicketsQuery.data ?? [])].map((ticket) => [ticket.id, ticket])
    ),
    [rankedTicketsQuery.data, tickets]
  );
  const rankedById = useMemo(
    () => new Map((priorityData?.ranked ?? []).map((item) => [item.ticket_id, item])),
    [priorityData]
  );
  const rankedQueue = useMemo(() => (
    (rankedTicketsQuery.isError ? [] : (priorityData?.ranked ?? []))
      .map((item) => ticketById.get(item.ticket_id))
      .filter((ticket): ticket is Ticket => Boolean(ticket && isActiveTicket(ticket)))
      .slice(0, 6)
  ), [priorityData, rankedTicketsQuery.isError, ticketById]);
  const usesIntelligenceQueue = rankedQueue.length > 0;
  const queue = useMemo(() => {
    return usesIntelligenceQueue ? rankedQueue : selectDeterministicQueue(tickets, 6);
  }, [rankedQueue, tickets, usesIntelligenceQueue]);

  const slaItems = slaData?.items ?? [];
  const breached = slaItems.filter((item) => item.status === "breached").length;
  const atRisk = slaItems.filter((item) => item.status === "at_risk").length;
  const onTrack = slaItems.filter((item) => item.status === "on_track").length;
  const slaHealth = slaItems.length ? Math.round((onTrack / slaItems.length) * 100) : null;
  const summary = summaryQuery.data;
  const activeTicketCount = summary?.active_tickets ?? activeTickets.length;
  const totalTicketCount = summary?.total_tickets ?? tickets.length;
  const p1Count = summary?.p1_active ?? activeTickets.filter((ticket) => ticket.priority.trim().toUpperCase() === "P1").length;
  const escalatedCount = summary?.escalated_active ?? activeTickets.filter((ticket) => ticket.status.trim().toLowerCase() === "escalated").length;
  const unassignedCount = summary?.unassigned_active ?? activeTickets.filter((ticket) => !ticket.assignee_id && !ticket.assignee_name && !ticket.external_assignee_name).length;
  const inactiveCount = summary?.inactive_tickets ?? tickets.length - activeTickets.length;
  const attentionCount = breached + atRisk;
  const activeServices = servicesQuery.data?.summary.active ?? 0;
  const openServiceRequests = serviceRequestsQuery.data?.summary.open ?? 0;

  const topTicket = queue[0];
  const topRecommendation = topTicket ? rankedById.get(topTicket.id) : undefined;
  const hasIntelligenceRanking = Boolean(topRecommendation && topTicket);
  const queueLoading = ticketsQuery.isLoading || authQuery.isLoading || (canUseIntelligence && (priorityQuery.isLoading || (rankedTicketIds.length > 0 && rankedTicketsQuery.isLoading)));
  const isEmptyActiveQueue = !queueLoading && queue.length === 0;

  const pulse = breached > 0
    ? { label: "Intervention required", body: `${breached} open ${breached === 1 ? "request has" : "requests have"} breached an SLA target.`, tone: "danger" as const }
    : p1Count > 0 || atRisk > 0
      ? {
          label: "Attention recommended",
          body: [
            p1Count > 0 ? `${p1Count} active P1 ${p1Count === 1 ? "ticket" : "tickets"}` : null,
            atRisk > 0 ? `${atRisk} SLA ${atRisk === 1 ? "clock" : "clocks"} at risk` : null,
          ].filter(Boolean).join(" · "),
          tone: "warning" as const,
        }
      : summaryQuery.isError && ticketsQuery.data?.hasMore
        ? { label: "Queue available", body: "The priority queue is visible, but complete operational totals need to be refreshed.", tone: "warning" as const }
      : activeTicketCount === 0
        ? { label: "Queue clear", body: "There are no active tickets in the current queue.", tone: "success" as const }
        : canUseIntelligence && slaQuery.isError
          ? { label: "Core queue is current", body: "Ticket data is available; SLA intelligence needs to be refreshed.", tone: "warning" as const }
          : demoWorkspace
            ? { label: "Sample queue stable", body: "No active P1 tickets are present in the sample queue.", tone: "success" as const }
            : slaData
              ? { label: "Operations stable", body: "No SLA risks or active P1 tickets are currently reported.", tone: "success" as const }
              : { label: "Core queue is current", body: "No active P1 tickets are present; SLA status is not included in this view.", tone: "success" as const };

  const pulseLoading = ticketsQuery.isLoading
    || summaryQuery.isLoading
    || authQuery.isLoading
    || (canUseIntelligence && slaQuery.isLoading && p1Count === 0);

  const unavailableSignals = [
    authQuery.isError ? "session capabilities" : null,
    canUseIntelligence && priorityQuery.isError ? "priority ranking" : null,
    canUseIntelligence && slaQuery.isError ? "SLA intelligence" : null,
    servicesQuery.isError ? "service catalog" : null,
    serviceRequestsQuery.isError ? "service request status" : null,
    summaryQuery.isError ? "complete operational totals" : null,
    canUseIntelligence && rankedTicketsQuery.isError ? "ranked ticket details" : null,
  ].filter((item): item is string => Boolean(item));
  const retryingUnavailable = authQuery.isFetching
    || (canUseIntelligence && (priorityQuery.isFetching || slaQuery.isFetching))
    || servicesQuery.isFetching
    || serviceRequestsQuery.isFetching
    || summaryQuery.isFetching
    || rankedTicketsQuery.isFetching;

  const retryUnavailableData = () => {
    const requests: Array<Promise<unknown>> = [];
    if (ticketsQuery.isError) requests.push(ticketsQuery.refetch());
    if (authQuery.isError) requests.push(authQuery.refetch());
    if (canUseIntelligence && priorityQuery.isError) requests.push(priorityQuery.refetch());
    if (canUseIntelligence && slaQuery.isError) requests.push(slaQuery.refetch());
    if (servicesQuery.isError) requests.push(servicesQuery.refetch());
    if (serviceRequestsQuery.isError) requests.push(serviceRequestsQuery.refetch());
    if (summaryQuery.isError) requests.push(summaryQuery.refetch());
    if (canUseIntelligence && rankedTicketsQuery.isError) requests.push(rankedTicketsQuery.refetch());
    void Promise.all(requests);
  };

  const exportAllTickets = async () => {
    setExporting(true);
    setExportError("");
    setExportNotice("");
    try {
      const result = await api.downloadReportCsv({
        startAt: new Date(0).toISOString(),
        endAt: new Date(Date.now() + 60_000).toISOString(),
        dateField: "created",
      });
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setExportNotice(`Exported ${result.rowCount.toLocaleString()} permitted ticket${result.rowCount === 1 ? "" : "s"}.`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "The complete ticket export could not be prepared.");
    } finally {
      setExporting(false);
    }
  };

  if (ticketsQuery.isError) {
    return (
      <div className="mx-auto max-w-3xl py-12">
        <ErrorState
          title="Operations data could not be loaded"
          description="The dashboard has no current ticket data, so operational metrics would be misleading. Check the connection and try again."
          actionLabel="Retry dashboard"
          onRetry={retryUnavailableData}
          retrying={ticketsQuery.isFetching}
        />
      </div>
    );
  }

  const secondaryPulse = slaData
    ? { label: "SLA attention", sublabel: "Breached or at risk", value: attentionCount }
    : { label: "Unassigned", sublabel: "Needs an owner", value: unassignedCount };

  return (
    <PageFrame width="wide">
      <PageHeader
        eyebrow={demoWorkspace ? "Demo workspace" : "Operations workspace"}
        icon={<Activity className="h-3.5 w-3.5" />}
        title="Operations Overview"
        description={
          <>
            {demoWorkspace
              ? "Sample ticket and service data"
              : authQuery.data?.name
                ? `Welcome back, ${authQuery.data.name.split(" ")[0]}`
                : "Current ticket and service data"}
            {" · "}{formatRefreshedAt(ticketsQuery.dataUpdatedAt)}
          </>
        }
        actions={
          <>
          <Button
            variant="secondary"
            onClick={() => void exportAllTickets()}
            disabled={ticketsQuery.isLoading || tickets.length === 0}
            pending={exporting}
            pendingLabel="Preparing export…"
            leadingIcon={<Download className="h-4 w-4" />}
          >
            Export CSV
          </Button>
          {canCreateTicket && <Button onClick={() => setNewTicketOpen(true)} leadingIcon={<Plus className="h-4 w-4" />}>New ticket</Button>}
          </>
        }
      />

      {exportError && <Alert variant="danger" title="Export failed">{exportError}</Alert>}
      {exportNotice && <Alert variant="success" title="Export ready">{exportNotice}</Alert>}

      {(priorityData?.truncated || slaData?.truncated) && (
        <Alert role="note" variant="warning" title="Operational intelligence is sampled" className="text-xs">
          {priorityData?.truncated ? `Priority ranking covers ${priorityData.analyzed_tickets.toLocaleString()} of ${priorityData.backlog_size.toLocaleString()} open tickets. ` : ""}
          {slaData?.truncated ? `SLA figures cover ${slaData.analyzed_tickets.toLocaleString()} of ${slaData.count.toLocaleString()} open tickets.` : ""}
        </Alert>
      )}

      {unavailableSignals.length > 0 && (
        <Alert
          variant="warning"
          title="Some current data needs attention"
          action={<Button variant="secondary" size="sm" onClick={retryUnavailableData} pending={retryingUnavailable} pendingLabel="Retrying…" leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}>Retry</Button>}
        >
          Could not refresh {unavailableSignals.join(", ")}. Available ticket data remains visible and unavailable values are not estimated.
        </Alert>
      )}

      <section
        aria-labelledby="operational-pulse-title"
        data-overview-section="operational-pulse"
        className="relative overflow-hidden rounded-2xl bg-ink-700 text-linen-50 shadow-[var(--shadow-raised)]"
      >
        <span aria-hidden="true" className="tickety-accent absolute inset-x-0 top-0 h-[3px]" />
        <div className="grid gap-5 p-5 pt-6 sm:p-6 sm:pt-7 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.13em] text-linen-200">
              <span className={cn("h-2 w-2 rounded-full", pulse.tone === "danger" ? "bg-rust-400" : pulse.tone === "warning" ? "bg-amber-400" : "bg-moss-400")} aria-hidden="true" />
              Operational pulse
            </div>
            {pulseLoading ? (
              <><Skeleton className="mt-5 h-8 w-56 bg-white/15" /><Skeleton className="mt-3 h-4 w-full max-w-md bg-white/15" /></>
            ) : (
              <>
                <h2 id="operational-pulse-title" className="mt-3 text-xl font-semibold tracking-[-0.02em] text-white">{pulse.label}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-linen-200">{pulse.body}</p>
              </>
            )}
          </div>
          <div className="grid min-w-0 grid-cols-1 divide-y divide-white/15 rounded-xl border border-white/10 bg-white/[0.04] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3 text-left sm:flex-col sm:justify-center sm:gap-1 sm:px-3 sm:py-4 sm:text-center">
              <p className="order-2 font-mono text-2xl font-medium tabular-nums text-white sm:order-1">{ticketsQuery.isLoading || summaryQuery.isLoading ? "—" : activeTicketCount}</p>
              <div className="order-1 min-w-0 sm:order-2">
                <p className="break-words text-xs font-medium leading-4 text-linen-100">Active</p>
                <p className="mt-0.5 break-words text-xs leading-4 text-linen-400">Open tickets</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3 text-left sm:flex-col sm:justify-center sm:gap-1 sm:px-3 sm:py-4 sm:text-center">
              <p className="order-2 font-mono text-2xl font-medium tabular-nums text-white sm:order-1">{ticketsQuery.isLoading || (canUseIntelligence && slaQuery.isLoading) ? "—" : secondaryPulse.value}</p>
              <div className="order-1 min-w-0 sm:order-2">
                <p className="break-words text-xs font-medium leading-4 text-linen-100">{secondaryPulse.label}</p>
                <p className="mt-0.5 break-words text-xs leading-4 text-linen-400">{secondaryPulse.sublabel}</p>
              </div>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3 text-left sm:flex-col sm:justify-center sm:gap-1 sm:px-3 sm:py-4 sm:text-center">
              <p className="order-2 font-mono text-2xl font-medium tabular-nums text-white sm:order-1">{ticketsQuery.isLoading ? "—" : p1Count}</p>
              <div className="order-1 min-w-0 sm:order-2">
                <p className="break-words text-xs font-medium leading-4 text-linen-100">P1 active</p>
                <p className="mt-0.5 break-words text-xs leading-4 text-linen-400">Critical priority</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div
        data-overview-decision-grid
        className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(18rem,0.75fr)] xl:items-start"
      >
        {!isEmptyActiveQueue && (
          <aside
            aria-labelledby="queue-guidance-title"
            data-overview-section="next-action"
            className="relative min-w-0 self-start overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 p-5 shadow-sm sm:p-6 xl:col-start-2 xl:row-start-1"
          >
            <span aria-hidden="true" className="tickety-accent absolute inset-x-0 top-0 h-[3px]" />
            <div className="flex items-center justify-between gap-3">
              <span className={cn("grid h-10 w-10 place-items-center rounded-xl", hasIntelligenceRanking ? "bg-semantic-primary text-white" : "bg-linen-300 text-ink-600")} aria-hidden="true">
                {hasIntelligenceRanking ? <Bot className="h-5 w-5" /> : <ListOrdered className="h-5 w-5" />}
              </span>
              <Badge variant={hasIntelligenceRanking ? "info" : "neutral"} dot>
                {hasIntelligenceRanking ? "Decision support" : demoWorkspace ? "Demo queue" : "Queue policy"}
              </Badge>
            </div>
            <p className="mt-5 font-mono text-xs font-medium uppercase tracking-[0.09em] text-ink-500">Priority guidance</p>
            <h2 id="queue-guidance-title" className="mt-1 text-xl font-semibold tracking-[-0.02em] text-ink-700">Next action</h2>
            <div id="priority-recommendation-summary" className="mt-4">
              {queueLoading ? (
                <div className="space-y-3" aria-busy="true"><Skeleton className="h-5 w-5/6" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-3/4" /><Skeleton className="mt-5 h-10 w-full" /></div>
              ) : hasIntelligenceRanking && topRecommendation && topTicket ? (
                <>
                  <p className="break-words text-sm font-semibold leading-5 text-ink-700 [overflow-wrap:anywhere]">Review “{topTicket.subject}” first.</p>
                  <p className="mt-2 text-sm leading-6 text-ink-600">It is top-ranked by the protected operational score. Equal scores retain the declared-priority queue order; review the evidence before acting.</p>
                  <dl className="mt-5 grid grid-cols-1 gap-2.5 xs:grid-cols-2">
                    <div className="rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="flex items-center gap-1.5 text-xs font-medium text-ink-600"><Gauge className="h-3.5 w-3.5" aria-hidden="true" />Escalation risk</dt><dd className="mt-1 font-mono text-base font-medium text-ink-700">{Math.round(topRecommendation.escalation_risk)}%</dd></div>
                    <div className="rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="flex items-center gap-1.5 text-xs font-medium text-ink-600"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />Age</dt><dd className="mt-1 font-mono text-base font-medium text-ink-700">{formatDurationHours(topRecommendation.age_hours)}</dd></div>
                    <div className="min-w-0 rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="flex items-center gap-1.5 text-xs font-medium text-ink-600"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Priority</dt><dd><ListText text={topRecommendation.priority} lines={2} className="mt-1 font-mono text-base font-medium text-ink-700" /></dd></div>
                    <div className="rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="flex items-center gap-1.5 text-xs font-medium text-ink-600"><Layers3 className="h-3.5 w-3.5" aria-hidden="true" />Complexity</dt><dd className="mt-1 font-mono text-base font-medium text-ink-700">{topRecommendation.complexity}/5</dd></div>
                  </dl>
                </>
              ) : topTicket ? (
                <>
                  <p className="break-words text-sm font-semibold leading-5 text-ink-700 [overflow-wrap:anywhere]">Review “{topTicket.subject}” first.</p>
                  <p className="mt-2 text-sm leading-6 text-ink-600">Selected by declared priority, then oldest first. AI-generated ticket content is not used for this queue policy.</p>
                  <dl className="mt-5 grid grid-cols-1 gap-2.5 xs:grid-cols-2">
                    <div className="min-w-0 rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="text-xs font-medium text-ink-600">Priority</dt><dd><ListText text={topTicket.priority} lines={2} className="mt-1 font-mono text-base font-medium text-ink-700" /></dd></div>
                    <div className="rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="text-xs font-medium text-ink-600">Age</dt><dd className="mt-1 font-mono text-base font-medium text-ink-700">{formatQueueAge(topTicket.created_at)}</dd></div>
                    <div className="min-w-0 rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="text-xs font-medium text-ink-600">Status</dt><dd><ListText text={topTicket.status} lines={2} className="mt-1 text-sm font-semibold text-ink-700" /></dd></div>
                    <div className="min-w-0 rounded-xl border border-linen-300 bg-linen-100 p-3"><dt className="text-xs font-medium text-ink-600">Owner</dt><dd><ListText text={topTicket.assignee_name || topTicket.external_assignee_name || "Unassigned"} lines={2} className="mt-1 text-sm font-semibold text-ink-700" /></dd></div>
                  </dl>
                </>
              ) : null}
            </div>
            {topTicket && !queueLoading && (
              <Link href={`/tickets/${topTicket.id}`} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-semantic-primary px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-semantic-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2">
                Review ticket <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </aside>
        )}

        <section
          aria-labelledby="priority-queue-title"
          data-overview-section="priority-queue"
          className="min-w-0 self-start overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm xl:col-start-1 xl:row-span-2 xl:row-start-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linen-300 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.09em] text-ink-500">Active work</p>
              <h2 id="priority-queue-title" className="mt-1 text-base font-semibold text-ink-700">Priority queue</h2>
              <p className="mt-1 text-xs leading-5 text-ink-600">
                {usesIntelligenceQueue
                  ? "Ranked by protected operational intelligence; content-assessed priority is shown beside each request."
                  : "Sorted by reported priority until protected ranking is available; content assessment remains visible when ready."}
              </p>
            </div>
            {!isEmptyActiveQueue && (
              <Link href="/tickets" className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-linen-500 bg-linen-50 px-3.5 text-xs font-semibold text-ink-700 shadow-sm transition-colors hover:border-ink-400 hover:bg-linen-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2">
                View all <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          {queueLoading ? (
            <div aria-label="Loading priority queue" aria-busy="true" className="space-y-3 p-5 sm:p-6">
              <span className="sr-only">Loading priority queue</span>
              {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-16 w-full" />)}
            </div>
          ) : queue.length === 0 ? (
            <EmptyState
              density="compact"
              title="The active queue is clear"
              description={
                inactiveCount > 0
                  ? "New and reopened tickets will appear here in operational priority order. Closed and historical tickets remain available in the full list."
                  : "New and reopened tickets will appear here in operational priority order."
              }
              icon={<CheckCircle2 className="h-5 w-5" />}
              action={
                canCreateTicket || inactiveCount > 0 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    {canCreateTicket && (
                      <Button onClick={() => setNewTicketOpen(true)} leadingIcon={<Plus className="h-4 w-4" />}>
                        New ticket
                      </Button>
                    )}
                    {inactiveCount > 0 && (
                      <Link
                        href="/tickets"
                        className={cn(
                          "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-linen-50",
                          canCreateTicket
                            ? "border-linen-500 bg-linen-50 text-ink-700 hover:border-ink-400 hover:bg-linen-200"
                            : "border-transparent bg-ink-700 text-white hover:bg-ink-600"
                        )}
                      >
                        View all tickets <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                ) : undefined
              }
              className="m-4 sm:m-5"
            />
          ) : (
            <>
              <div className="divide-y divide-linen-300 xl:hidden">
                {queue.map((ticket, index) => {
                  const ranked = rankedById.get(ticket.id);
                  return (
                    <article
                      key={ticket.id}
                      aria-describedby={index === 0 ? "priority-recommendation-summary" : undefined}
                      className={cn("relative p-4", index === 0 && "bg-[var(--color-primary-soft)]", index >= 4 && "hidden sm:block")}
                    >
                      {index === 0 && <span aria-hidden="true" className="tickety-accent absolute inset-y-0 left-0 w-[3px]" />}
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-grid h-7 w-7 shrink-0 place-items-center rounded-full bg-linen-200 font-mono text-xs font-medium text-ink-600">{index + 1}</span>
                        <TicketPriorityIndicator ticket={ticket} compact className="max-w-28 shrink" />
                        {index === 0 && <span className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-semantic-primary">Recommended</span>}
                        <TicketStatusBadge status={ticket.status} className="ml-auto max-w-[8rem]" />
                      </div>
                      <Link href={`/tickets/${ticket.id}`} className="mt-2.5 block text-ink-700 hover:text-semantic-primary hover:underline"><ListText text={ticket.subject} lines={2} className="text-sm font-semibold leading-5" /></Link>
                      <TicketSentimentSubtitle ticket={ticket} />
                      <ListText text={ranked ? intelligenceQueueReason(ranked) : deterministicQueueReason(ticket)} lines={2} className="mt-1 text-xs leading-5 text-ink-600" />
                      <p className="mt-2 flex min-w-0 items-start gap-1.5 text-xs text-ink-600"><UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><ListText text={ticket.assignee_name || ticket.external_assignee_name || "Unassigned"} lines={2} /></p>
                      <p className="mt-1 text-xs text-ink-500" title={ticketLastCommunicationAt(ticket) || undefined}>Updated {formatTimeAgo(ticketLastCommunicationAt(ticket))}</p>
                    </article>
                  );
                })}
              </div>
              <div className="hidden xl:block">
                <table className="w-full table-fixed text-left [&_td]:align-top [&_td]:whitespace-normal [&_td]:[overflow-wrap:anywhere] [&_th]:whitespace-normal">
                  <caption className="sr-only">Highest priority active tickets</caption>
                  <colgroup>
                    <col className="w-16" />
                    <col />
                    <col className="w-[22%]" />
                    <col className="w-[19%]" />
                    {usesIntelligenceQueue ? <col className="w-20" /> : null}
                  </colgroup>
                  <thead className="bg-linen-100 font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-600">
                    <tr>
                      <th scope="col" className="px-3 py-3 text-center">Rank</th>
                      <th scope="col" className="px-3 py-3">Request</th>
                      <th scope="col" className="px-3 py-3">Owner</th>
                      <th scope="col" className="px-3 py-3">Status</th>
                      {usesIntelligenceQueue ? <th scope="col" className="px-3 py-3 text-right">Signal</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-linen-300">
                    {queue.map((ticket, index) => {
                      const ranked = rankedById.get(ticket.id);
                      return (
                        <tr
                          key={ticket.id}
                          aria-describedby={index === 0 ? "priority-recommendation-summary" : undefined}
                          className={cn("group transition-colors hover:bg-linen-100", index === 0 && "bg-[var(--color-primary-soft)]")}
                        >
                          <td className="relative px-3 py-4 text-center">
                            {index === 0 && <span aria-hidden="true" className="tickety-accent absolute inset-y-0 left-0 w-[3px]" />}
                            <span className="inline-grid h-7 w-7 place-items-center rounded-full bg-linen-200 font-mono text-xs font-medium text-ink-600">{index + 1}</span>
                          </td>
                          <td className="min-w-0 px-3 py-4">
                            <div className="flex min-w-0 items-center gap-2">
                              <TicketPriorityIndicator ticket={ticket} compact className="max-w-28" />
                              <div className="min-w-0 flex-1">
                                <Link href={`/tickets/${ticket.id}`} className="block text-ink-700 hover:text-semantic-primary hover:underline"><ListText text={ticket.subject} lines={2} className="text-sm font-semibold leading-5" /></Link>
                                <TicketSentimentSubtitle ticket={ticket} />
                              </div>
                            </div>
                            <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-ink-600">
                              {index === 0 && <span className="shrink-0 font-mono text-xs font-medium uppercase tracking-[0.06em] text-semantic-primary">Recommended</span>}
                              <ListText text={ranked ? intelligenceQueueReason(ranked) : deterministicQueueReason(ticket)} lines={2} className="min-w-0 flex-1" />
                            </p>
                            <ListText text={`Requester: ${requesterName(ticket)}${requesterEmail(ticket) ? ` · ${requesterEmail(ticket)}` : ""}`} lines={2} className="mt-1 text-xs text-ink-600" />
                            <p className="mt-0.5 text-xs text-ink-500">Created {formatTimeAgo(ticketCreatedAt(ticket))} · Last contact {formatTimeAgo(ticketLastCommunicationAt(ticket))}</p>
                          </td>
                          <td className="min-w-0 px-3 py-4"><span className="flex min-w-0 items-start gap-1.5 text-xs text-ink-600"><UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><ListText text={ticket.assignee_name || ticket.external_assignee_name || "Unassigned"} lines={2} className="min-w-0 flex-1" /></span></td>
                          <td className="px-3 py-4"><TicketStatusBadge status={ticket.status} /></td>
                          {usesIntelligenceQueue ? (
                            <td className="px-3 py-4 text-right">{ranked ? <span className="inline-flex items-baseline gap-1 whitespace-nowrap"><span className="font-mono text-sm font-medium tabular-nums text-ink-700">{Math.round(ranked.score)}</span><span className="text-xs uppercase text-ink-600">score</span></span> : "—"}</td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <aside
          aria-labelledby="workload-context-title"
          data-overview-section="workload-context"
          className={cn(
            "min-w-0 self-start overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm",
            isEmptyActiveQueue ? "xl:col-start-2 xl:row-start-1" : "xl:col-start-2 xl:row-start-2"
          )}
        >
          <div className="border-b border-linen-300 px-5 py-4">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.09em] text-ink-500">Operational context</p>
            <h2 id="workload-context-title" className="mt-1 text-base font-semibold text-ink-700">Workload context</h2>
            <p className="mt-1 text-xs leading-5 text-ink-600">Supporting signals for the current queue.</p>
          </div>
          <div className="grid divide-y divide-linen-300 sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:grid-cols-1 xl:divide-x-0 xl:divide-y">
            <ContextMetric
              label="Ticket volume"
              value={totalTicketCount}
              supporting={`${activeTicketCount} active · ${inactiveCount} inactive`}
              icon={<TicketIcon className="h-4 w-4" />}
              loading={ticketsQuery.isLoading || summaryQuery.isLoading}
            />
            {canUseIntelligence ? (
              <ContextMetric
                label="SLA on track"
                value={slaQuery.isError ? "Unavailable" : slaHealth == null ? "—" : `${slaHealth}%`}
                supporting={slaQuery.isError ? "SLA data needs to be refreshed" : slaItems.length ? `${onTrack} of ${slaItems.length} tracked clocks` : "No active SLA clocks"}
                icon={<ShieldCheck className="h-4 w-4" />}
                tone={slaQuery.isError ? "danger" : slaHealth != null && slaHealth < 80 ? "warning" : "success"}
                loading={slaQuery.isLoading}
              />
            ) : (
              <ContextMetric
                label="Escalated"
                value={escalatedCount}
                supporting={escalatedCount ? "Active tickets requiring attention" : "No active escalations"}
                icon={<AlertTriangle className="h-4 w-4" />}
                tone={escalatedCount ? "warning" : "success"}
                loading={ticketsQuery.isLoading || authQuery.isLoading}
              />
            )}
            <ContextMetric
              label="Active services"
              value={servicesQuery.isError ? "Unavailable" : activeServices}
              supporting={serviceRequestsQuery.isError ? "Request status needs to be refreshed" : `${openServiceRequests} open service ${openServiceRequests === 1 ? "request" : "requests"}`}
              icon={<ServerCog className="h-4 w-4" />}
              tone={servicesQuery.isError || serviceRequestsQuery.isError ? "danger" : openServiceRequests ? "warning" : "neutral"}
              loading={servicesQuery.isLoading || serviceRequestsQuery.isLoading}
            />
          </div>
        </aside>
      </div>

      {canCreateTicket && <NewTicketModal open={newTicketOpen} onClose={() => setNewTicketOpen(false)} />}
    </PageFrame>
  );
}
