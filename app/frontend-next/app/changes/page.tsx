"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  GitBranch,
  Plus,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { api, APIError } from "@/lib/api";
import type { AuthContext, ChangeApproval, ChangeRecord, UserOut } from "@/lib/types";
import { cn, formatTimeAgo, priorityColor } from "@/lib/utils";
import { formatLocalDateTime, resolvedLocalTimeZone } from "@/lib/date-time";
import { changeSchedule, type ChangeTimeInput } from "@/lib/change-schedule";
import { APPROVAL_OPEN_STATUSES, approvalDisplayName, availableApprovers, canDecideChangeApproval, type ChangeDecision } from "@/lib/change-approval";
import { ApprovalRow } from "@/components/changes/ApprovalRow";
import { ChangeConfirmation } from "@/components/changes/ChangeConfirmation";
import { ChangeTimeField } from "@/components/changes/ChangeTimeField";
import { Alert, Button, DataListCard, DataTable, DataTableViewport, Dialog, EmptyState, ErrorState, ListText, Skeleton } from "@/components/ui";
import { RegisterActions, RegisterTitle } from "@/components/ui/RegisterActions";
import { PageFrame, PageHeader, SummaryStrip } from "@/components/layout/PageLayout";

const STATUSES = ["", "Draft", "Submitted", "CAB Review", "Approved", "In Progress", "Completed", "Rejected", "Cancelled"];
const TERMINAL_STATUSES = new Set(["Completed", "Rejected", "Cancelled"]);
const CREATE_STATUSES = ["Draft", "Submitted"];
const CHANGE_TRANSITIONS: Record<string, string[]> = {
  Draft: ["Submitted", "Cancelled"],
  Submitted: ["CAB Review", "Cancelled"],
  "CAB Review": ["Approved", "Cancelled"],
  Approved: ["In Progress", "Cancelled"],
  "In Progress": ["Completed", "Cancelled"],
};
const CHANGE_APPROVAL_PAGE_SIZE = 50;
const TYPES = ["Normal", "Standard", "Emergency"];
const RISKS = ["Low", "Medium", "High"];
const PRIORITIES = ["P1", "P2", "P3", "P4"];

const STATUS_STYLES: Record<string, string> = {
  Draft: "border-linen-500 bg-linen-300 text-ink-600",
  Submitted: "border-clay-400/40 bg-clay-400/10 text-clay-700",
  Approved: "border-moss-500/30 bg-moss-500/10 text-moss-700",
  "In Progress": "border-clay-400/30 bg-clay-400/10 text-clay-700",
  Completed: "border-moss-500/40 bg-moss-500/15 text-moss-700",
  Rejected: "border-rust-400/30 bg-rust-400/10 text-rust-600",
  Cancelled: "border-linen-500 bg-linen-300 text-ink-500",
};
const RISK_STYLES: Record<string, string> = {
  Low: "border-moss-500/30 bg-moss-500/10 text-moss-700",
  Medium: "border-amber-400/40 bg-amber-400/10 text-amber-700",
  High: "border-rust-400/30 bg-rust-400/10 text-rust-600",
};
const TYPE_STYLES: Record<string, string> = {
  Normal: "border-clay-400/30 bg-clay-400/10 text-clay-700",
  Standard: "border-moss-500/30 bg-moss-500/10 text-moss-700",
  Emergency: "border-rust-400/30 bg-rust-400/10 text-rust-600",
};

function errorMessage(error: unknown) { return error instanceof Error ? error.message : error ? String(error) : "An unexpected error occurred."; }
function formatDate(value: string | null) { return formatLocalDateTime(value, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, value ? "Invalid date" : "Not scheduled"); }
function Pill({ value, styles }: { value: string; styles: Record<string, string> }) { return <span className={cn("inline-flex max-w-full whitespace-normal rounded-xl border px-2.5 py-1 text-[11px] font-semibold leading-4 [overflow-wrap:anywhere]", styles[value] ?? "border-linen-500 bg-linen-300 text-ink-600")}>{value}</span>; }
function canManageChangeRecords(user?: AuthContext) { return Boolean(user?.is_active && ["admin", "supervisor"].includes(user.role.toLowerCase())); }
function isEligibleOperationalUser(user: UserOut) { return user.is_active && ["admin", "supervisor", "agent"].includes(user.role.toLowerCase()); }

export default function ChangesPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [formChange, setFormChange] = useState<ChangeRecord | null | undefined>(undefined);
  const [viewing, setViewing] = useState<ChangeRecord | null>(null);
  const registerHeading = useRef<HTMLHeadingElement>(null);
  const [deleting, setDeleting] = useState<ChangeRecord | null>(null);

  const authQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const verifiedCurrentUser = authQuery.isError ? undefined : authQuery.data;
  const canManageChanges = canManageChangeRecords(verifiedCurrentUser);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const changesQuery = useInfiniteQuery({
    queryKey: ["changes", statusFilter, debouncedSearch],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.getChangesPage({ status: statusFilter || undefined, search: debouncedSearch || undefined, limit: 25, offset: pageParam }),
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.offset + lastPage.limit : undefined,
  });
  const usersQuery = useQuery({ queryKey: ["users", "change-options"], queryFn: () => api.getUsersPage({ isActive: true, limit: 200 }), enabled: canManageChanges });
  const createMutation = useMutation({ mutationFn: (payload: Partial<ChangeRecord>) => api.createChange(payload), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["changes"] }); setFormChange(undefined); } });
  const updateMutation = useMutation({ mutationFn: ({ id, payload }: { id: string; payload: Partial<ChangeRecord> }) => api.updateChange(id, payload), onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["changes"] }); setFormChange(undefined); } });
  const deleteMutation = useMutation({
    mutationFn: api.deleteChange,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["changes"] }),
  });

  const filtered = useMemo(() => changesQuery.data?.pages.flatMap((page) => page.changes) ?? [], [changesQuery.data]);
  const eligibleUsers = useMemo(() => (usersQuery.data?.users ?? []).filter(isEligibleOperationalUser), [usersQuery.data]);
  const hasFilters = Boolean(debouncedSearch || statusFilter);
  const summary = changesQuery.data?.pages[0]?.summary;
  const pendingReview = summary?.awaitingReview ?? 0;
  const inProgress = summary?.inProgress ?? 0;
  const highRisk = summary?.highRisk ?? 0;
  const resetFormErrors = () => { createMutation.reset(); updateMutation.reset(); };

  const showActions = canManageChanges && filtered.some((change) => !TERMINAL_STATUSES.has(change.status));
  const renderChanges = (Entry: typeof ChangeRow) => filtered.map((change) => (
    <Entry
      key={change.id}
      change={change}
      showActions={showActions}
      canEdit={canManageChanges && !TERMINAL_STATUSES.has(change.status)}
      canDelete={canManageChanges && change.status === "Draft"}
      onView={() => setViewing(change)}
      onEdit={() => { resetFormErrors(); setFormChange(change); }}
      onDelete={() => { deleteMutation.reset(); setDeleting(change); }}
    />
  ));

  return <PageFrame width="wide" className="pb-10">
    <PageHeader eyebrow="Release governance" icon={<GitBranch className="h-4 w-4" />} title="Changes" description="Plan operational changes, document risk and rollback readiness, and capture accountable approvals." actions={canManageChanges ? <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { resetFormErrors(); setFormChange(null); }}>New change</Button> : undefined} />

    {authQuery.isError && <Alert variant="warning" title="Change permissions could not be checked" action={<Button size="sm" variant="secondary" pending={authQuery.isFetching} pendingLabel="Retrying…" onClick={() => void authQuery.refetch()}>Retry</Button>}>The register remains available in read-only mode until your access can be verified.</Alert>}
    {usersQuery.data?.hasMore && <Alert variant="info" title="Assignee directory is truncated">The first 200 active accounts are available for change ownership and approval workflows. Search the Agents directory before assigning an account outside this list.</Alert>}

    {(pendingReview > 0 || inProgress > 0 || highRisk > 0) && <SummaryStrip label="Change overview" className="xl:grid-cols-3">{[{ label: "Awaiting review", value: pendingReview, note: "Submitted for approval" }, { label: "In progress", value: inProgress, note: "Execution underway" }, { label: "High risk", value: highRisk, note: "Active records needing attention" }].filter((metric) => metric.value > 0).map((metric) => <div key={metric.label} className="rounded-2xl border border-linen-400 bg-linen-50 p-4 shadow-[var(--shadow-card)]"><p className="text-xs font-medium text-ink-500">{metric.label}</p><p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-ink-800">{metric.value}</p><p className="mt-1 text-xs text-ink-400">{metric.note}</p></div>)}</SummaryStrip>}

    <section className="overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-[var(--shadow-card)]">
      <div className="flex flex-col gap-3 border-b border-linen-400 p-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 ref={registerHeading} tabIndex={-1} className="text-sm font-semibold text-ink-800">Change register</h2>
          <p className="mt-0.5 text-xs text-ink-500" aria-live="polite">
            {changesQuery.isLoading ? "Loading changes…" : `${filtered.length} ${filtered.length === 1 ? "record" : "records"} loaded${changesQuery.hasNextPage ? ", with more available" : ""}`}
          </p>
        </div>
        <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_12rem] md:w-[29rem]">
          <label className="relative min-w-0">
            <span className="sr-only">Search changes</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
            <input type="search" maxLength={200} className="input-base input-search min-h-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Title, type, ID or owner" />
          </label>
          <label>
            <span className="sr-only">Filter by status</span>
            <select className="input-base min-h-10" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              {STATUSES.map((status) => <option key={status || "all"} value={status}>{status || "All statuses"}</option>)}
            </select>
          </label>
        </div>
      </div>
      {changesQuery.isRefetchError && filtered.length > 0 && (
        <Alert className="m-4" variant="warning" title="Change register could not be refreshed" action={
          <Button size="sm" variant="secondary" pending={changesQuery.isFetching} pendingLabel="Refreshing…" onClick={() => void changesQuery.refetch()}>Refresh</Button>
        }>
          These records may be out of date.
        </Alert>
      )}
      {changesQuery.isLoading ? <RegisterSkeleton /> : changesQuery.isError && !filtered.length ? (
        <div className="p-4"><ErrorState title="Changes could not be loaded" description={errorMessage(changesQuery.error)} onRetry={() => changesQuery.refetch()} retrying={changesQuery.isFetching} /></div>
      ) : !filtered.length ? (
        <div className="p-4">
          <EmptyState
            icon={<GitBranch className="h-5 w-5" />}
            title={hasFilters ? "No matching changes" : "No changes recorded"}
            description={hasFilters ? "Adjust the search or status filter to broaden this view." : canManageChanges ? "Create a governed change record before modifying a production service." : "No governed change records are available to review."}
            action={hasFilters ? (
              <Button variant="secondary" onClick={() => { setSearch(""); setDebouncedSearch(""); setStatusFilter(""); }}>Clear filters</Button>
            ) : canManageChanges ? (
              <Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { resetFormErrors(); setFormChange(null); }}>Create first change</Button>
            ) : undefined}
          />
        </div>
      ) : (
        <>
          <DataTableViewport label="Change register" className="hidden md:block">
            <DataTable className="min-w-[700px]">
              <colgroup>
                <col />
                <col className="w-[18%]" />
                <col className="w-[18%]" />
                <col className="w-[21%]" />
                {showActions && <col className="w-36" />}
              </colgroup>
              <thead className="border-b border-linen-400 bg-linen-100 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                <tr>
                  <th scope="col" className="py-3 pl-4 pr-2">Change</th>
                  <th scope="col" className="px-2 py-3">Type &amp; risk</th>
                  <th scope="col" className="px-2 py-3">Status</th>
                  <th scope="col" className="px-2 py-3">Schedule</th>
                  {showActions && <th scope="col" className="py-3 pl-2 pr-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-linen-300">{renderChanges(ChangeRow)}</tbody>
            </DataTable>
          </DataTableViewport>
          <div className="grid gap-3 bg-linen-100/60 p-3 md:hidden">{renderChanges(ChangeCard)}</div>
          {changesQuery.isFetchNextPageError && (
            <div className="border-t border-linen-300 p-4">
              <Alert variant="danger" title="More changes could not be loaded" action={<Button size="sm" variant="secondary" onClick={() => void changesQuery.fetchNextPage()}>Retry</Button>}>
                The change records already shown remain available.
              </Alert>
            </div>
          )}
          {changesQuery.hasNextPage && !changesQuery.isFetchNextPageError && (
            <div className="flex justify-center border-t border-linen-300 p-4">
              <Button variant="secondary" onClick={() => void changesQuery.fetchNextPage()} pending={changesQuery.isFetchingNextPage} pendingLabel="Loading…">Load more changes</Button>
            </div>
          )}
        </>
      )}
    </section>

    {canManageChanges && <ChangeFormDialog key={formChange?.id ?? (formChange === null ? "new" : "closed")} open={formChange !== undefined} change={formChange ?? null} users={eligibleUsers} usersUnavailable={usersQuery.isError} onOpenChange={(open) => { if (!open && !createMutation.isPending && !updateMutation.isPending) setFormChange(undefined); }} onSubmit={(payload) => formChange ? updateMutation.mutate({ id: formChange.id, payload }) : createMutation.mutate(payload)} pending={createMutation.isPending || updateMutation.isPending} error={createMutation.error || updateMutation.error} />}
    {viewing && (
      <ChangeDetailDialog
        change={viewing}
        currentUser={verifiedCurrentUser}
        canManage={canManageChanges}
        users={eligibleUsers}
        usersUnavailable={canManageChanges && usersQuery.isError}
        usersLoading={usersQuery.isLoading}
        onOpenChange={(open) => { if (!open) setViewing(null); }}
      />
    )}
    {canManageChanges && deleting && (
      <ChangeConfirmation
        action="delete"
        change={deleting}
        successFocusRef={registerHeading}
        conflict={deleteMutation.error instanceof APIError && deleteMutation.error.status === 409}
        onConfirm={() => deleteMutation.mutateAsync(deleting.id)}
        onClose={(refresh) => {
          setDeleting(null);
          if (refresh) void queryClient.invalidateQueries({ queryKey: ["changes"] });
        }}
      />
    )}
  </PageFrame>;
}

function RegisterSkeleton() { return <div className="space-y-3 p-5" role="status" aria-label="Loading changes"><Skeleton className="h-10 w-full" />{[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-14 w-full" />)}</div>; }
type ChangeEntryProps = {
  change: ChangeRecord;
  showActions: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onView: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

function ChangePriority({ priority }: Pick<ChangeRecord, "priority">) {
  return priority ? (
    <span className={cn("inline-flex rounded-xl border px-2.5 py-1 text-[11px] font-semibold leading-4", priorityColor(priority))}>
      {priority}
    </span>
  ) : null;
}

function ChangeRow({ change, showActions, canEdit, canDelete, onView, onEdit, onDelete }: ChangeEntryProps) {
  return (
    <tr className="transition-colors hover:bg-linen-100/80">
      <td className="py-4 pl-4 pr-2"><RegisterTitle record={change} onView={onView} /></td>
      <td className="px-2 py-4">
        <Pill value={change.change_type} styles={TYPE_STYLES} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Pill value={change.risk_level} styles={RISK_STYLES} />
          <ChangePriority priority={change.priority} />
        </div>
      </td>
      <td className="px-2 py-4">
        <Pill value={change.status} styles={STATUS_STYLES} />
        <ListText text={change.assigned_name || "Unassigned"} lines={2} className="mt-2 text-xs text-ink-600" />
      </td>
      <td className="px-2 py-4 text-xs text-ink-600">
        <span className="block font-medium">{formatDate(change.scheduled_start)}</span>
        {change.scheduled_end && <span className="mt-1 block text-ink-500">Ends {formatDate(change.scheduled_end)}</span>}
      </td>
      {showActions && (
        <td className="py-4 pl-2 pr-4">
          {canEdit && <RegisterActions record={change} onEdit={onEdit} onDelete={canDelete ? onDelete : undefined} />}
        </td>
      )}
    </tr>
  );
}

function ChangeCard({ change, canEdit, canDelete, onView, onEdit, onDelete }: ChangeEntryProps) {
  return (
    <DataListCard>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <RegisterTitle record={change} onView={onView} />
        <ChangePriority priority={change.priority} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Pill value={change.status} styles={STATUS_STYLES} />
        <Pill value={change.change_type} styles={TYPE_STYLES} />
        <Pill value={change.risk_level} styles={RISK_STYLES} />
      </div>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs font-medium text-ink-700">
        <dt className="font-normal text-ink-500">Owner</dt>
        <dd><ListText text={change.assigned_name || "Unassigned"} /></dd>
        <dt className="font-normal text-ink-500">Start</dt>
        <dd>{formatDate(change.scheduled_start)}</dd>
        {change.scheduled_end && <><dt className="font-normal text-ink-500">End</dt><dd>{formatDate(change.scheduled_end)}</dd></>}
      </dl>
      {canEdit && (
        <div className="mt-4 border-t border-linen-300 pt-3">
          <RegisterActions record={change} onEdit={onEdit} onDelete={canDelete ? onDelete : undefined} />
        </div>
      )}
    </DataListCard>
  );
}

function ChangeFormDialog({ open, change, users, usersUnavailable, onOpenChange, onSubmit, pending, error }: { open: boolean; change: ChangeRecord | null; users: UserOut[]; usersUnavailable: boolean; onOpenChange: (open: boolean) => void; onSubmit: (payload: Partial<ChangeRecord>) => void; pending: boolean; error: unknown }) {
  const formId = useId();
  const [title, setTitle] = useState(change?.title ?? "");
  const [description, setDescription] = useState(change?.description ?? "");
  const [type, setType] = useState(change?.change_type ?? "Normal");
  const [status, setStatus] = useState(change?.status ?? "Draft");
  const [priority, setPriority] = useState(change?.priority ?? "P2");
  const [risk, setRisk] = useState(change?.risk_level ?? "Low");
  const [impact, setImpact] = useState(change?.impact ?? "");
  const [rollback, setRollback] = useState(change?.rollback_plan ?? "");
  const [testPlan, setTestPlan] = useState(change?.test_plan ?? "");
  const [start, setStart] = useState<ChangeTimeInput>();
  const [end, setEnd] = useState<ChangeTimeInput>();
  const [assignedTo, setAssignedTo] = useState(change?.assigned_to ?? "");
  const statusOptions = change
    ? [change.status, ...(CHANGE_TRANSITIONS[change.status] ?? [])]
    : CREATE_STATUSES;
  const schedule = changeSchedule(change, start, end);
  const submit = () => {
    if (!schedule.fields || !title.trim() || pending) return;
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      change_type: type,
      status,
      priority,
      risk_level: risk,
      impact: impact.trim() || null,
      rollback_plan: rollback.trim() || null,
      test_plan: testPlan.trim() || null,
      ...schedule.fields,
      assigned_to: assignedTo || null,
    });
  };

  return <Dialog
    open={open}
    onOpenChange={onOpenChange}
    title={change ? "Edit change" : "Create change"}
    description="Document scope, controls, ownership, and execution timing before review."
    dismissible={!pending}
    className="max-w-3xl"
    footer={
      <>
        <Button variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button type="submit" form={formId} pending={pending} pendingLabel={change ? "Saving…" : "Creating…"} disabled={!title.trim() || !schedule.fields}>
          {change ? "Save changes" : "Create change"}
        </Button>
      </>
    }
  >
    <form id={formId} className="space-y-5" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {Boolean(error) && <Alert variant="danger" title={change ? "Changes were not saved" : "Change was not created"}>{errorMessage(error)}</Alert>}{usersUnavailable && <Alert variant="warning" title="Assignees unavailable">The user directory could not be loaded. You can save this change without an assignee.</Alert>}<Field label="Title" required><input autoFocus required className="input-base" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What will change?" /></Field><Field label="Description"><textarea className="input-base min-h-24 resize-y" maxLength={20_000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Purpose, scope, dependencies, and expected outcome" /></Field>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="Status"><select className="input-base" value={status} onChange={(event) => setStatus(event.target.value)}>{statusOptions.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Change type"><select className="input-base" value={type} onChange={(event) => setType(event.target.value)}>{TYPES.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Risk"><select className="input-base" value={risk} onChange={(event) => setRisk(event.target.value)}>{RISKS.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Priority"><select className="input-base" value={priority} onChange={(event) => setPriority(event.target.value)}>{PRIORITIES.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Assignee"><select className="input-base" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} disabled={usersUnavailable}><option value="">Unassigned</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select></Field></div>
      <fieldset className="min-w-0 rounded-xl border border-linen-400 p-3">
        <legend className="max-w-full px-1 text-xs font-semibold text-ink-700 [overflow-wrap:anywhere]">Schedule · {resolvedLocalTimeZone()}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <ChangeTimeField label="Scheduled start" time={schedule.start} onChange={setStart} />
          <ChangeTimeField label="Scheduled end" time={schedule.end} onChange={setEnd} />
        </div>
      </fieldset>
      <Field label="Impact"><textarea className="input-base min-h-20 resize-y" maxLength={2_000} value={impact} onChange={(event) => setImpact(event.target.value)} placeholder="Customer, service, security, and operational impact" /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Rollback plan"><textarea className="input-base min-h-28 resize-y" maxLength={20_000} value={rollback} onChange={(event) => setRollback(event.target.value)} placeholder="Trigger, steps, owner, and recovery validation" /></Field><Field label="Test plan"><textarea className="input-base min-h-28 resize-y" maxLength={20_000} value={testPlan} onChange={(event) => setTestPlan(event.target.value)} placeholder="Pre-change checks and success criteria" /></Field></div>
    </form>
  </Dialog>;
}

function ChangeDetailDialog({ change, currentUser, canManage, users, usersUnavailable, usersLoading, onOpenChange }: {
  change: ChangeRecord;
  currentUser?: AuthContext;
  canManage: boolean;
  users: UserOut[];
  usersUnavailable: boolean;
  usersLoading: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const approvalsHeading = useRef<HTMLHeadingElement>(null);
  const [approverId, setApproverId] = useState("");
  const [decision, setDecision] = useState<{ approval: ChangeApproval; value: ChangeDecision } | null>(null);
  const detailQuery = useQuery({
    queryKey: ["change", change.id],
    queryFn: () => api.getChange(change.id),
    initialData: change,
    initialDataUpdatedAt: 0,
  });
  const approvalsQuery = useInfiniteQuery({
    queryKey: ["change-approvals", change.id],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.getChangeApprovals(change.id, { limit: CHANGE_APPROVAL_PAGE_SIZE, offset: pageParam }),
    getNextPageParam: (lastPage) => lastPage.hasMore && lastPage.approvals.length > 0 ? lastPage.offset + lastPage.approvals.length : undefined,
  });
  const addMutation = useMutation({
    mutationFn: (id: string) => api.addChangeApproval(change.id, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["change-approvals", change.id] });
      setApproverId("");
      approvalsHeading.current?.focus();
    },
  });
  const refreshChange = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["change-approvals", change.id] }),
    queryClient.invalidateQueries({ queryKey: ["change", change.id] }),
    queryClient.invalidateQueries({ queryKey: ["changes"] }),
  ]);
  const decideMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: ChangeDecision }) => api.decideApproval(change.id, id, value),
    onSuccess: refreshChange,
  });
  const approvals = useMemo(() => approvalsQuery.data?.pages.flatMap((page) => page.approvals) ?? [], [approvalsQuery.data]);
  const current = detailQuery.data;
  const refreshFailed = detailQuery.isError || approvalsQuery.isRefetchError;
  const canAssign = canManage && APPROVAL_OPEN_STATUSES.has(current.status);
  const candidates = availableApprovers(users, current, approvals);
  const selectedApprover = candidates.find((user) => user.id === approverId);
  const loadingOptions = usersLoading || approvalsQuery.isLoading;
  const assignmentDisabled = usersUnavailable || loadingOptions || !candidates.length || refreshFailed
    || approvalsQuery.isError || addMutation.isPending;
  const approverPrompt = loadingOptions ? "Loading…"
    : usersUnavailable || approvalsQuery.isError ? "Unavailable"
    : candidates.length ? "Select approver" : "No other reviewers";
  const selected = decision && approvals.find((item) => item.id === decision.approval.id && item.approver_id === decision.approval.approver_id);
  const decisionAllowed = selected && !refreshFailed && canDecideChangeApproval(currentUser, current, selected);
  return <>
    <Dialog
      open
      onOpenChange={onOpenChange}
      dismissible={!addMutation.isPending}
      title={current.title}
      description={`Change ${current.id.slice(0, 8).toUpperCase()}`}
      className="max-w-3xl"
    >
      <div className="space-y-6 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap gap-2">
          <Pill value={current.status} styles={STATUS_STYLES} />
          <Pill value={current.change_type} styles={TYPE_STYLES} />
          <Pill value={current.risk_level} styles={RISK_STYLES} />
          <ChangePriority priority={current.priority} />
        </div>
        <dl className="grid gap-4 rounded-xl border border-linen-400 bg-linen-100 p-4 sm:grid-cols-2">
          <Detail label="Assignee" value={current.assigned_name || "Unassigned"} />
          <Detail label="Requester" value={current.requested_name || "Unknown"} />
          <Detail label="Start" value={formatDate(current.scheduled_start)} />
          <Detail label="End" value={formatDate(current.scheduled_end)} />
        </dl>
        <Narrative label="Description" value={current.description} />
        <Narrative label="Impact" value={current.impact} />
        <div className="grid gap-4 sm:grid-cols-2">
          <NarrativeCard label="Rollback plan" value={current.rollback_plan} />
          <NarrativeCard label="Test plan" value={current.test_plan} />
        </div>
        <section className="border-t border-linen-400 pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 ref={approvalsHeading} tabIndex={-1} className="text-sm font-semibold text-ink-800">Approvals</h3>
              <p className="mt-1 text-xs text-ink-600" aria-live="polite">
                {approvalsQuery.isLoading ? "Loading approvals…" : approvals.length
                  ? `${approvals.length} ${approvals.length === 1 ? "approval" : "approvals"} loaded${approvalsQuery.hasNextPage ? ", more available" : ""}.`
                  : "Reviewers and their decisions appear here."}
              </p>
            </div>
            {canAssign && (
              <div className="flex gap-2">
                <label className="min-w-0 flex-1 sm:w-56">
                  <span className="sr-only">Select approver</span>
                  <select
                    className="input-base min-h-11"
                    value={selectedApprover?.id ?? ""}
                    onChange={(event) => {
                      addMutation.reset();
                      setApproverId(event.target.value);
                    }}
                    disabled={assignmentDisabled}
                  >
                    <option value="">{approverPrompt}</option>
                    {candidates.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                  </select>
                </label>
                <Button
                  size="sm"
                  aria-label="Add approver"
                  leadingIcon={<UserPlus aria-hidden="true" className="h-4 w-4" />}
                  pending={addMutation.isPending}
                  pendingLabel="Adding…"
                  disabled={!selectedApprover || assignmentDisabled}
                  onClick={() => { if (selectedApprover && !assignmentDisabled) addMutation.mutate(selectedApprover.id); }}
                >
                  Add
                </Button>
              </div>
            )}
          </div>
          {canAssign && usersUnavailable && (
            <Alert className="mt-4" variant="warning" title="Approver directory unavailable">
              Existing decisions remain visible, but new approvers cannot be added.
            </Alert>
          )}
          {canAssign && addMutation.error && (
            <Alert className="mt-4" variant="danger" title="Approver was not added">{errorMessage(addMutation.error)}</Alert>
          )}
          {refreshFailed && (
            <Alert className="mt-4" variant="warning" title="Latest change unavailable" action={
              <Button size="sm" variant="secondary" pending={detailQuery.isFetching || approvalsQuery.isFetching} pendingLabel="Refreshing…" onClick={() => void refreshChange()}>Refresh</Button>
            }>
              Showing the last loaded data. Refresh the change before editing approvals.
            </Alert>
          )}
          <div className="mt-4">
            {approvalsQuery.isLoading ? (
              <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
            ) : approvalsQuery.isError && !approvals.length ? (
              <ErrorState className="min-h-40" title="Approvals could not be loaded" description={errorMessage(approvalsQuery.error)} onRetry={() => approvalsQuery.refetch()} retrying={approvalsQuery.isFetching} />
            ) : approvals.length ? (
              <div className="space-y-3">
                <div className="divide-y divide-linen-300 rounded-xl border border-linen-400">
                  {approvals.map((approval) => (
                    <ApprovalRow
                      key={approval.id}
                      approval={approval}
                      canDecide={!refreshFailed && canDecideChangeApproval(currentUser, current, approval)}
                      pending={decideMutation.isPending || addMutation.isPending}
                      onDecision={(value) => {
                        decideMutation.reset();
                        setDecision({ approval, value });
                      }}
                    />
                  ))}
                </div>
                {approvalsQuery.isFetchNextPageError && (
                  <Alert variant="danger" title="More approvals could not be loaded" action={
                    <Button size="sm" variant="secondary" onClick={() => void approvalsQuery.fetchNextPage()}>Retry</Button>
                  }>
                    The approvals already shown remain available.
                  </Alert>
                )}
                {approvalsQuery.hasNextPage && !approvalsQuery.isFetchNextPageError && (
                  <div className="text-center">
                    <Button size="sm" variant="secondary" pending={approvalsQuery.isFetchingNextPage} pendingLabel="Loading more…" onClick={() => void approvalsQuery.fetchNextPage()}>Load more approvals</Button>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                className="min-h-40"
                icon={<ShieldCheck className="h-5 w-5" />}
                title="No approvers assigned"
                description={canAssign && !assignmentDisabled ? "Add the first reviewer to begin the approval trail." : "No reviewers have been assigned to this change."}
              />
            )}
          </div>
        </section>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
          {current.created_at && <span>Created {formatTimeAgo(current.created_at)}</span>}
          {current.updated_at && <span>Updated {formatTimeAgo(current.updated_at)}</span>}
          {current.completed_at && <span>Completed {formatTimeAgo(current.completed_at)}</span>}
        </div>
      </div>
    </Dialog>
    {decision && (decisionAllowed || decideMutation.isPending) && (
      <ChangeConfirmation
        action={decision.value}
        change={current}
        approver={approvalDisplayName(decision.approval)}
        successFocusRef={approvalsHeading}
        conflict={decideMutation.error instanceof APIError && decideMutation.error.status === 409}
        onConfirm={async () => {
          if (!decisionAllowed || !selected?.approver_id) throw new Error("Decision unavailable");
          await decideMutation.mutateAsync({ id: selected.approver_id, value: decision.value });
        }}
        onClose={(refresh) => {
          setDecision(null);
          if (refresh) void refreshChange();
        }}
      />
    )}
  </>;
}

function Field({ label, required = false, children }: { label: string; required?: boolean; children: ReactNode }) { return <label className="block space-y-1.5"><span className="text-xs font-semibold text-ink-600">{label}{required && <span className="text-rust-600"> *</span>}</span>{children}</label>; }
function Detail({ label, value }: { label: string; value: string }) { return <div><dt className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">{label}</dt><dd className="mt-1 text-sm text-ink-700">{value}</dd></div>; }
function Narrative({ label, value }: { label: string; value: string | null }) { if (!value) return null; return <section><h3 className="text-xs font-semibold uppercase tracking-wider text-ink-400">{label}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink-700">{value}</p></section>; }
function NarrativeCard({ label, value }: { label: string; value: string | null }) { return <section className="rounded-xl border border-linen-400 p-4"><h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-500"><Check className="h-3.5 w-3.5" aria-hidden="true" />{label}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-ink-700">{value || "Not documented"}</p></section>; }
