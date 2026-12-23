"use client";

import { RequirementInput, RequirementTextarea } from "@/components/requirements/BoundedText";

import { captureRequirementDraftSave, readRequirementEditor, rememberRequirementEditor, readRequirementSourceDraft, readRequirementDecisionDraft } from "@/lib/requirement-editor-cache";
import { invalidateRequirementOverviews } from "@/lib/requirement-workspace-query";
import { requirementSourceQuery } from "@/lib/requirement-source-query";
import { requirementTextBounds } from "@/lib/requirement-text";
import { parseRequirementCriteria } from "@/lib/requirement-criteria";
import { requirementErrorMessage } from "@/lib/requirement-errors";

import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, FileText, Plus, Sparkles, ArrowUpRight } from "lucide-react";
import { requirementBriefFilename, requirementBrief, requirementStoryText } from "@/lib/requirement-export";
import { InitiativeHeader } from "@/components/requirements/InitiativeHeader";
import { InitiativeResults } from "@/components/requirements/InitiativeResults";
import { RequirementHistoryPanel } from "@/components/requirements/RequirementHistoryPanel";
import { CrossReviewPanel } from "@/components/requirements/CrossReviewPanel";
import { SourceExplorer } from "@/components/requirements/SourceExplorer";
import { SourceIntakeForm } from "@/components/requirements/SourceIntakeForm";
import { Field, controlScrollMargins, inputStyle, keepControlInView, panelStyle, kinds, priorities } from "@/components/requirements/fields";
import { SignOffDecisions } from "@/components/requirements/SignOffDecisions";
import { DecisionLog } from "@/components/requirements/DecisionLog";
import { AIRequirementReview } from "@/components/requirements/AIRequirementReview";
import { AcceptanceCriteriaEditor } from "@/components/requirements/AcceptanceCriteriaEditor";
import { RequirementFilters, allRequirements, focusFilter } from "@/components/requirements/RequirementFilters";
import { RequirementForm, useRequirementFormNavigation } from "@/components/requirements/RequirementForm";
import { RequirementCard } from "@/components/requirements/RequirementCard";
import { requirementRequestTypeLabels, type SourceReviewFilter, filterSources, orderRequirements, type RequirementOrder, reviewUnavailableReason, sourceRequirementCounts, blockedRequirementIds, filterRequirements, workspaceFocus } from "@/lib/requirement-workspace";
import { api, APIError } from "@/lib/api";
import type { SourceKind, BusinessRequirement, GatherSuggestions, RequirementAssistance, RequirementDraft, RequirementPriority, RequirementWorkspaceDetail } from "@/lib/requirements-types";
import { Button, ConfirmDialog } from "@/components/ui";
import { LoginLink } from "@/components/layout/LoginLink";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";
import { formatLocalDateTime } from "@/lib/date-time";

const blankDraft: RequirementDraft = { source_id: "", title: "", actor: "", action: "", benefit: "", evidence_quote: "", acceptance_criteria: [], priority: "should" };
function ErrorMessage({ error }: { error: unknown }) {
  return error ? <p role="alert" className="rounded-lg border border-rust-400/30 bg-rust-400/10 p-3 text-sm text-rust-600">{requirementErrorMessage(error)}</p> : null;
}

function exportBrief(detail: RequirementWorkspaceDetail) {
  const blob = new Blob([requirementBrief(detail)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = requirementBriefFilename(detail.workspace);
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function RequirementsPage() {
  return <Suspense fallback={<p role="status">Loading requirements…</p>}><RequirementsContent /></Suspense>;
}

function RequirementsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("initiative") || null;
  function initiativeURL(id: string | null) {
    const query = new URLSearchParams(params.toString());
    if (id) query.set("initiative", id);
    else query.delete("initiative");
    return `/requirements${query.size ? `?${query.toString()}` : ""}`;
  }
  function setSelected(id: string | null) { router.push(initiativeURL(id)); }
  const [filters, setFilters] = useState({ input: "", search: "", offset: 0 });
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [requestType, setRequestType] = useState<"approved_project" | "enhancement">("approved_project");
  const queryClient = useQueryClient();
  const auth = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const allowed = !auth.isError && auth.data?.auth_kind === "session" && auth.data?.is_active && ["agent", "supervisor", "admin"].includes(auth.data.role.toLowerCase());

  async function create(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError(null);
    try {
      const workspace = await api.createRequirementWorkspace({ title, objective, request_type: requestType });
      await queryClient.invalidateQueries({ queryKey: ["requirement-workspaces"] });
      setSelected(workspace.id); setCreating(false); setTitle(""); setObjective("");
    } catch (caught) { setError(caught); }
    finally { setPending(false); }
  }

  if (auth.isPending) return <p role="status">Checking access…</p>;
  if (!allowed) {
    const needsSignIn = auth.isSuccess && auth.data.auth_kind === "demo_fallback";
    const description = auth.isError ? "We couldn’t check your access to requirements."
      : !needsSignIn ? "An active agent, supervisor, or administrator account is required."
      : selected ? "Sign in with your operations account to open this initiative."
      : "Sign in with your operations account to view and create initiatives.";
    return (
      <PageFrame>
        <PageHeader
          eyebrow="Business operations"
          icon={<ClipboardList size={16} />}
          title="Requirements"
          description={description}
          actions={needsSignIn && (
            <LoginLink label="Sign in to continue" className="min-h-11 border-transparent bg-ink-700 px-4 text-white shadow-sm hover:bg-ink-600" />
          )}
        />
        <ErrorMessage error={auth.error} />
      </PageFrame>
    );
  }
  if (selected) return <Workspace key={`${auth.data.id}:${selected}`} userId={auth.data.id} id={selected} canAI={auth.data?.app_mode === "production" || auth.data?.role.toLowerCase() === "admin"} onBack={() => setSelected(null)} />;

  return <PageFrame>
    <PageHeader eyebrow="Business operations" icon={<ClipboardList size={16} />} title="Business requirements, in context" description="A shared place to understand the need, resolve uncertainty, and shape work worth delivering." actions={<Button leadingIcon={<Plus size={16} />} onClick={() => setCreating(!creating)}>New initiative</Button>} />
    {creating && <form onSubmit={create} aria-busy={pending} className={panelStyle}>
      <fieldset disabled={pending} className="space-y-4">
      <h2 className="text-lg font-semibold">Start an initiative</h2>
      <Field label="Initiative name"><RequirementInput required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} className={inputStyle} placeholder="For example: simplify supplier onboarding" /></Field>
      <Field label="Request type"><select className={inputStyle} value={requestType} onChange={event => setRequestType(event.target.value as "approved_project" | "enhancement")}>{Object.entries(requirementRequestTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Business objective"><RequirementTextarea required minLength={10} maxLength={4000} rows={3} value={objective} onChange={event => setObjective(event.target.value)} className={inputStyle} placeholder="What outcome should improve, and for whom?" /></Field>
      <p className="text-xs text-ink-500">Visible to you and workspace administrators.</p>
      <ErrorMessage error={error} /><Button type="submit" pending={pending}>Create initiative</Button>
      </fieldset>
    </form>}
    <InitiativeResults filters={filters} onChange={setFilters} initiativeURL={initiativeURL} />
  </PageFrame>;
}

function Workspace({ id, userId, canAI, onBack }: { id: string; userId: string; canAI: boolean; onBack: () => void }) {
  const editorClient = useQueryClient();
  const [restored] = useState(() => readRequirementEditor(editorClient, userId, id));
  const query = useQuery({ queryKey: ["requirement-workspace", id], queryFn: () => api.getRequirementWorkspace(id) });
  const [historyItem, setHistoryItem] = useState<{ id: string } | null>(null);
  const historyOpener = useRef<HTMLButtonElement | null>(null);
  const [decisionsOpen, setDecisionsOpen] = useState(() => Boolean(readRequirementDecisionDraft(editorClient, userId, id)));
  const [decisionScope, setDecisionScope] = useState("");
  const [decisionRequest, setDecisionRequest] = useState<{ id: string; includeRecorded?: boolean } | null>(null);
  const [questionSeed, setQuestionSeed] = useState<{ question: string; requirementId: string | null } | null>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  const [sourceFormOpen, setSourceFormOpen] = useState(() => Boolean(readRequirementSourceDraft(editorClient, userId, id)));
  const sourceFocusRequestRef = useRef<string | null>(null);
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceKindFilter, setSourceKindFilter] = useState<SourceKind | "">("");
  const [sourceReviewFilter, setSourceReviewFilter] = useState<SourceReviewFilter>("all");
  const [sourceView, setSourceView] = useState<{ id: string; focus?: { quote: string; reference: string } }>();
  const sourceViewing = sourceView?.id ?? "";
  const nextRequirement = useRef<string | null>(null);
  const [listWindow, setListWindow] = useState({ key: "", limit: 20 });
  const [order, setOrder] = useState<RequirementOrder>("recorded");
  const [filters, setFilters] = useState(allRequirements);
  const { filter, search, sourceFilter } = filters;
  const evidenceSearch = useRef<HTMLInputElement>(null);
  const requirementSearch = useRef<HTMLInputElement>(null);
  const requirementHeading = useRef<HTMLHeadingElement>(null);
  const [draftAssumptions, setDraftAssumptions] = useState<string[]>(restored?.assumptions || []);
  const [draft, setDraft] = useState<RequirementDraft>(restored?.draft || { ...blankDraft });
  const [criteria, setCriteria] = useState<string[]>(restored?.criteria || []);
  const draftSource = useRef<HTMLSelectElement>(null);
  const evidenceBounds = useMemo(() => requirementTextBounds(draft.evidence_quote, 4000), [draft.evidence_quote]);
  const parsedCriteria = useMemo(() => parseRequirementCriteria(criteria), [criteria]);
  const [draftBaseline, setDraftBaseline] = useState(restored?.baseline || "");
  const [editing, setEditing] = useState<BusinessRequirement | undefined>(restored?.editing);
  const [showForm, setShowForm] = useState(restored?.showForm || false);
  const [operationPending, setPending] = useState("");
  const [decisionPending, setDecisionPending] = useState(false);
  const pending = operationPending || (decisionPending ? "decision" : "");
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState(restored ? "Unsaved work restored in this tab. Review it before saving." : "");
  const [reviewing, setReviewing] = useState<BusinessRequirement | null>(restored?.reviewing || null);
  const [reviewerRole, setReviewerRole] = useState(restored?.reviewerRole || "Product Owner");
  const [reviewNote, setReviewNote] = useState(restored?.reviewNote || "");
  const [gathered, setGathered] = useState<GatherSuggestions | null>(null);
  const [assistance, setAssistance] = useState<{ item: BusinessRequirement; result: RequirementAssistance } | null>(null);
  const source = useQuery(requirementSourceQuery(userId, id, draft.source_id, api.getRequirementSource, showForm));
  const evidence = useQuery(requirementSourceQuery(userId, id, sourceViewing, api.getRequirementSource));
  const detail = query.data;
  const assistanceItem = detail?.requirements.find(item => item.id === assistance?.item.id);
  const sourceCounts = useMemo(() => sourceRequirementCounts(detail?.requirements || []), [detail?.requirements]);
  const overview = useMemo(() => detail ? {
    focus: workspaceFocus(detail),
    blockedIds: blockedRequirementIds(detail.requirements, detail.decisions),
    questions: filterRequirements(detail.requirements, "", "questions", detail.decisions).length,
    deliveryReady: detail.requirements.filter(item => item.priority !== "wont" && item.story).length,
    sourceNames: new Map(detail.sources.map(item => [item.id, item.title])),
  } : null, [detail]);
  const visibleItems = useMemo(() => detail ? orderRequirements(filterRequirements(detail.requirements, search, filter, detail.decisions, sourceFilter), order) : [], [detail, search, filter, order, sourceFilter]);
  const listKey = JSON.stringify([search, filter, order, sourceFilter]);
  const visibleLimit = listWindow.key === listKey ? listWindow.limit : 20;
  const displayedItems = visibleItems.slice(0, visibleLimit);
  const remaining = Math.min(20, visibleItems.length - displayedItems.length);

  function showMore() {
    nextRequirement.current = visibleItems[displayedItems.length]?.id ?? null;
    setListWindow({ key: listKey, limit: visibleLimit + 20 });
  }

  const sourceQuery = sourceSearch.trim().toLocaleLowerCase();
  const unexploredSourceCount = useMemo(() => filterSources(detail?.sources || [], "", "", "unreviewed", sourceCounts).length, [detail?.sources, sourceCounts]);
  const visibleSources = useMemo(() => filterSources(detail?.sources || [], sourceQuery, sourceKindFilter, sourceReviewFilter, sourceCounts), [detail?.sources, sourceQuery, sourceKindFilter, sourceReviewFilter, sourceCounts]);
  function resetEvidenceFilters() {
    setSourceSearch("");
    setSourceKindFilter("");
    setSourceReviewFilter("all");
  }
  function revealSource(sourceId: string, focus?: { quote: string; reference: string }) {
    resetEvidenceFilters();
    setSourceView({ id: sourceId, focus });
  }
  function jumpToSource(sourceId: string, focus?: { quote: string; reference: string }) {
    sourceFocusRequestRef.current = sourceId;
    revealSource(sourceId, focus);
  }
  const dirty = showForm && JSON.stringify([draft, criteria]) !== draftBaseline;
  const unsaved = dirty || Boolean(reviewing && reviewNote.trim());
  const { switchEditor, cancelEditor, titleRef, newButtonRef, confirming, keepEditing, discard } =
    useRequirementFormNavigation(unsaved, Boolean(pending), () => setNotice(""));
  useEffect(() => {
    rememberRequirementEditor(editorClient, userId, id, unsaved ? {
      draft, criteria, baseline: draftBaseline, assumptions: draftAssumptions,
      editing, showForm, reviewing, reviewerRole, reviewNote,
    } : null);
  }, [editorClient, userId, id, unsaved, draft, criteria, draftBaseline, draftAssumptions, editing, showForm, reviewing, reviewerRole, reviewNote]);

  function trackQuestion(question: string, requirementId: string | null) {
    setQuestionSeed({ question, requirementId });
    setDecisionsOpen(true);
  }

  function signOff(row: BusinessRequirement) {
    switchEditor(() => { setReviewing(row); setShowForm(false); setReviewNote(""); });
  }

  async function refreshSavedWorkspace() {
    await invalidateRequirementOverviews(editorClient);
    return query.refetch();
  }

  async function run(label: string, operation: () => Promise<unknown>, success?: () => void, refresh = true) {
    if (pending) return;
    const isCurrent = captureRequirementDraftSave(editorClient, userId, id);
    setPending(label); setError(null); setNotice("");
    try { await operation(); setNotice(refresh ? "Saved." : "Ready for review."); if (isCurrent()) success?.(); if (refresh) await refreshSavedWorkspace(); }
    catch (caught) {
      setError(caught);
      if (caught instanceof APIError && caught.status === 409) await query.refetch({ throwOnError: false });
    }
    finally { setPending(""); }
  }

  function edit(row?: BusinessRequirement) {
    setEditing(row);
    const nextDraft = row ? { source_id: row.source_id, title: row.title, actor: row.actor, action: row.action, benefit: row.benefit, evidence_quote: row.evidence_quote, acceptance_criteria: row.acceptance_criteria, priority: row.priority } : { ...blankDraft, source_id: detail?.sources[0]?.id || "" };
    const nextCriteria = row?.acceptance_criteria || [];
    setDraft(nextDraft); setCriteria(nextCriteria);
    setDraftBaseline(JSON.stringify([nextDraft, nextCriteria]));
    setShowForm(true); setReviewing(null); setDraftAssumptions([]); setError(null);
  }

  function captureFromSource(sourceId: string, excerpt = "") {
    switchEditor(() => {
      edit();
      const empty = { ...blankDraft, source_id: sourceId };
      setDraft({ ...empty, evidence_quote: excerpt });
      setDraftBaseline(JSON.stringify([empty, []]));
      setNotice("");
    });
  }

  async function saveDraft() {
    if (editOutdated) { setError(new Error("Review the latest saved version before saving these edits.")); return; }
    if (!evidenceBounds.valid) { setError(new Error("Use 10–4,000 evidence characters after trimming spaces, without NUL characters.")); return; }
    if (parsedCriteria.issue) { setError(new Error(parsedCriteria.issue)); return; }
    let saved: Awaited<ReturnType<typeof api.saveBusinessRequirement>> | undefined;
    await run("requirement", async () => {
      saved = await api.saveBusinessRequirement(id, { ...draft, acceptance_criteria: parsedCriteria.criteria }, editing);
    }, () => {
      rememberRequirementEditor(editorClient, userId, id, null);
      setShowForm(false); setEditing(undefined);
      if (saved?.unchanged) setNotice("No business content changed. The existing agreement, story and revision were preserved.");
      else if (saved?.reused) {
        setFilters(allRequirements);
        setNotice(`This requirement already exists as ${saved.reference}. Its saved agreement and history were preserved.`);
      }
    });
  }

  async function saveSource(data: Parameters<typeof api.addRequirementSource>[1]) {
    let saved: Awaited<ReturnType<typeof api.addRequirementSource>> | undefined;
    await run("source", async () => { saved = await api.addRequirementSource(id, data); }, () => {
      setSourceFormOpen(false);
      if (saved) {
        revealSource(saved.id);
        setNotice(saved.reused ? `This content is already saved as “${saved.title}”. The existing evidence was reused.` : "Source saved.");
      }
    });
    return Boolean(saved);
  }

  const canDeliverSnapshot = Boolean(detail) && !pending && !query.isFetching && !query.isError;
  function exportCurrentBrief() {
    if (detail && canDeliverSnapshot) exportBrief(detail);
  }

  const header = <InitiativeHeader
    detail={detail}
    deliveryReady={overview?.deliveryReady ?? 0}
    error={query.error}
    fetching={query.isFetching}
    saving={Boolean(pending)}
    onBack={onBack}
    onRefresh={() => void query.refetch()}
    onExport={canDeliverSnapshot ? exportCurrentBrief : undefined}
  />;
  if (!detail || !overview) return <PageFrame>{header}</PageFrame>;
  const { focus, blockedIds, questions, sourceNames } = overview;
  const currentEdit = editing ? detail.requirements.find(item => item.id === editing.id) : undefined;
  const editOutdated = Boolean(editing && (!currentEdit || currentEdit.revision !== editing.revision));
  const currentReview = reviewing ? detail.requirements.find(item => item.id === reviewing.id) : undefined;
  const reviewIssue = reviewing ? reviewUnavailableReason(reviewing, currentReview, blockedIds.has(reviewing.id)) : null;

  function openHistory(id: string, trigger: HTMLButtonElement) {
    historyOpener.current = trigger;
    setHistoryItem({ id });
  }

  function listTitleRef(title: HTMLHeadingElement | null) {
    requirementHeading.current = title;
    const trigger = historyOpener.current;
    if (!title || historyItem || !trigger) return;
    historyOpener.current = null;
    const target = trigger.isConnected && !trigger.disabled ? trigger : title;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: target === title ? "start" : "center" });
  }

  function openDecisions(scope: string, decisionId = "") {
    setDecisionScope(scope);
    setDecisionRequest({ id: decisionId, includeRecorded: !decisionId });
    setDecisionsOpen(true);
  }

  function followFocus() {
    if (focus.action === "decisions") openDecisions("", focus.decisionId);
    else if (focus.action === "source") {
      sourceHeading.current?.focus({ preventScroll: true });
      sourceHeading.current?.scrollIntoView({ block: "start" });
    }
    else if (focus.action === "deferred" || focus.action === "questions") {
      setFilters({ ...allRequirements, filter: focus.action, search: focus.action === "questions" ? focus.reference : "" });
      requirementHeading.current?.focus({ preventScroll: true });
      requirementHeading.current?.scrollIntoView({ block: "start" });
    }
    else if (focus.action === "review") signOff(focus.item);
    else if (focus.action === "capture") switchEditor(() => edit());
    else if (focus.action === "gather") jumpToSource(focus.sourceId);
    else if (focus.action === "story") void run(focus.item.id, () => api.createRequirementStory(id, focus.item));
    else exportCurrentBrief();
  }

  return <PageFrame width="wide">
    {header}
    <ConfirmDialog
      open={confirming}
      onOpenChange={open => { if (!open) keepEditing(); }}
      title="Discard unsaved changes?"
      description="Your current requirement edits or sign-off note have not been saved. Keep editing, or discard them to continue."
      cancelLabel="Keep editing"
      confirmLabel="Discard and continue"
      destructive
      onConfirm={discard}
    />
    <section className="flex flex-col gap-5 rounded-xl border border-clay-300/40 bg-gradient-to-r from-[#06243A] to-[#103E50] p-5 text-white sm:flex-row sm:items-center sm:justify-between" aria-label="Suggested focus">
      <div className="min-w-0 max-w-2xl [overflow-wrap:anywhere]"><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-200">Worth your attention</p><h2 className="mt-2 text-lg font-medium">{focus.title}</h2><p className="mt-2 line-clamp-5 text-sm leading-6 text-slate-200">{focus.reason}</p></div>
      <Button className="shrink-0" variant="secondary" trailingIcon={<ArrowUpRight size={15} />} disabled={Boolean(pending) || (focus.action === "export" && !canDeliverSnapshot)} onClick={followFocus}>{focus.label}</Button>
    </section>
    <DecisionLog
      workspaceId={id}
      userId={userId}
      requirements={detail.requirements}
      decisions={detail.decisions || []}
      decisionRequest={decisionRequest}
      pending={Boolean(pending)}
      onPendingChange={setDecisionPending}
      refreshFailed={query.isError}
      onSaved={refreshSavedWorkspace}
      scope={decisionScope}
      onScopeChange={setDecisionScope}
      open={decisionsOpen}
      onToggle={() => setDecisionsOpen(!decisionsOpen)}
      seed={questionSeed}
      onSeedUsed={() => setQuestionSeed(null)}
      onFindRequirements={requirementId => setFilters({
        ...allRequirements,
        search: detail.requirements.find(item => item.id === requirementId)?.reference || "",
      })}
    />
    <ErrorMessage error={error} />{notice && <p role="status" className="text-sm text-moss-700">{notice}</p>}
    <div className="grid items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
      <aside className={`min-w-0 space-y-4 ${controlScrollMargins}`} aria-label="Business context" onFocus={keepControlInView}>
        <SourceIntakeForm
          workspaceId={id}
          userId={userId}
          sourceCount={detail.sources.length}
          unexploredCount={unexploredSourceCount}
          headingRef={sourceHeading}
          open={sourceFormOpen}
          onOpenChange={setSourceFormOpen}
          pending={pending}
          onSave={saveSource}
        />
        {detail.sources.length > 0 && <div className="space-y-2">
          <Field label="Find evidence by title"><input ref={evidenceSearch} type="search" className={inputStyle} value={sourceSearch} onChange={event => setSourceSearch(event.target.value)} /></Field>
          <Field label="Filter evidence by type"><select className={inputStyle} value={sourceKindFilter} onChange={event => setSourceKindFilter(event.target.value as SourceKind | "")}><option value="">All source types</option>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Show evidence"><select className={inputStyle} value={sourceReviewFilter} onChange={event => setSourceReviewFilter(event.target.value as SourceReviewFilter)}><option value="all">All evidence</option><option value="unreviewed">Needs exploration ({unexploredSourceCount})</option><option value="background">Kept as background</option><option value="linked">Linked to requirements</option><option value="unlinked">Without linked requirements</option></select></Field>
          {(sourceQuery || sourceKindFilter || sourceReviewFilter !== "all") && <p role="status" className="text-xs text-ink-400">{visibleSources.length} of {detail.sources.length} sources shown. Supporting context does not need a requirement.</p>}
          {visibleSources.length === 0 && <Button size="sm" variant="ghost" onClick={() => { resetEvidenceFilters(); focusFilter(evidenceSearch.current); }}>Show all evidence</Button>}
        </div>}
        {visibleSources.map(item => <div key={item.id} className="space-y-3 rounded-xl border border-linen-400 bg-white p-4">
          <button type="button" aria-expanded={sourceViewing === item.id} aria-controls={`source-content-${item.id}`} className="w-full rounded-md text-left focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]" onClick={() => setSourceView(sourceViewing === item.id ? undefined : { id: item.id })}>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-clay-700">{kinds[item.kind]}</span><h3 className="mt-1 text-sm font-semibold text-ink-700 [overflow-wrap:anywhere]">{item.title}</h3>
            <p className="mt-1 text-xs text-ink-400">{sourceCounts.get(item.id) || 0} linked {sourceCounts.get(item.id) === 1 ? "requirement" : "requirements"}</p>
            <span className="mt-2 inline-block text-xs font-medium text-clay-700 underline underline-offset-2">{sourceViewing === item.id ? "Hide source text" : "Read source text"}</span>
          </button>
          {item.context_reviewed_at && <p className="text-xs text-moss-700">Kept as background · {formatLocalDateTime(item.context_reviewed_at)} · {item.context_reviewed_by || "Former member"}</p>}
          {(!sourceCounts.has(item.id) || item.context_reviewed_at) && <div className="space-y-1"><Button size="sm" variant="ghost" pending={pending === `context-${item.id}`} disabled={Boolean(pending)} onClick={() => run(`context-${item.id}`, async () => { await api.reviewRequirementSourceContext(id, item.id, !item.context_reviewed_at); })}>{item.context_reviewed_at ? "Revisit source" : "Keep as background"}</Button><p className="text-xs text-ink-400">Background material stays available for future exploration and evidence.</p></div>}
          {Boolean(sourceCounts.get(item.id)) && <a href="#requirement-list" className="inline-block text-xs font-medium text-clay-700 underline underline-offset-2" onClick={() => setFilters({ ...allRequirements, sourceFilter: item.id })}>View linked requirements</a>}
          <div id={`source-content-${item.id}`} hidden={sourceViewing !== item.id}>
            {sourceViewing === item.id && <SourceExplorer
              userId={userId}
              workspaceId={id}
              sourceId={item.id}
              title={item.title}
              content={evidence.data?.content}
              loading={evidence.isFetching}
              error={evidence.error}
              onRetry={() => evidence.refetch()}
              focus={sourceView?.focus}
              focusRequestRef={sourceFocusRequestRef}
              canAI={canAI}
              busy={Boolean(pending)}
              onCapture={excerpt => captureFromSource(item.id, excerpt)}
              onExplore={excerpt => run(`gather-${item.id}`, async () => {
                setGathered(null);
                setGathered(await api.gatherRequirements(id, item.id, excerpt));
              }, undefined, false)}
            />}
          </div>
          <div className="flex flex-wrap gap-1"><Button size="sm" variant="ghost" disabled={Boolean(pending)} onClick={() => captureFromSource(item.id)}>Link a requirement</Button>
            {canAI && <Button size="sm" variant="secondary" leadingIcon={<Sparkles size={13} />} pending={pending === `gather-${item.id}`} disabled={Boolean(pending)} onClick={() => run(`gather-${item.id}`, async () => { setGathered(null); setGathered(await api.gatherRequirements(id, item.id)); }, undefined, false)}>Explore with AI</Button>}
          </div>
        </div>)}
        {canAI && <p className="text-xs leading-5 text-ink-400">AI uses your configured provider and the material you select. Suggestions need your review; they never sign off requirements.</p>}
      </aside>
      <section className="min-w-0 space-y-5" aria-label="Requirements and decisions">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="requirement-list" ref={listTitleRef} tabIndex={-1} className="scroll-mt-20 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-5">Requirements & decisions</h2>
            <p className="mt-1 text-xs text-ink-400">{questions ? `${questions} ${questions === 1 ? "item needs" : "items need"} clarification` : "Keep the evidence, decision and delivery story together"}</p>
          </div>
          <Button ref={newButtonRef} leadingIcon={<Plus size={15} />} disabled={!detail.sources.length || Boolean(pending)} onClick={() => switchEditor(() => edit())}>New requirement</Button>
        </div>
        <RequirementFilters
          searchRef={requirementSearch}
          value={filters}
          onChange={setFilters}
          order={order}
          onOrder={setOrder}
          sourceNames={sourceNames}
          count={visibleItems.length}
          total={detail.requirements.length}
        />
    {canAI && detail.requirements.length >= 2 && <CrossReviewPanel workspaceId={id} items={detail.requirements} onQuestion={trackQuestion} />}
    {historyItem && <RequirementHistoryPanel
      key={historyItem.id}
      workspaceId={id}
      request={historyItem}
      sourceNames={sourceNames}
      revision={detail.requirements.find(item => item.id === historyItem.id)?.revision || 0}
      onDecisions={() => openDecisions(historyItem.id)}
      onClose={() => setHistoryItem(null)}
    />}
    {gathered && <section className={`${panelStyle} space-y-4`} aria-label="AI gathering suggestions">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">AI gathering suggestions</h2><Button variant="ghost" onClick={() => setGathered(null)}>Dismiss suggestions</Button></div>
      <p className="text-xs text-ink-400">{gathered.model} · {detail.sources.find(item => item.id === gathered.source_id)?.title}</p>
      {gathered.scope === "excerpt" && <p className="text-sm text-ink-500">These suggestions cover only your selected passage. Explore other passages to review the rest of the source.</p>}
      {gathered.source_truncated && <p className="text-sm text-amber-800">Only part of this source fit in the analysis. Review the full source for missing requirements.</p>}
      {gathered.discarded_candidates > 0 && <p className="text-sm text-amber-800">{gathered.discarded_candidates} suggestions were excluded because their evidence could not be matched to the source.</p>}
      {gathered.candidates.length === 0 && <p className="text-sm">No verifiable requirements were found. You can gather a requirement manually.</p>}
      {gathered.questions.length > 0 && <div><h3 className="text-sm font-semibold">Questions for stakeholders</h3><ul className="list-disc pl-5 text-sm">{gathered.questions.map((question, index) => <li key={index}>{question}<Button size="sm" variant="ghost" onClick={() => trackQuestion(question, null)}>Track question</Button></li>)}</ul></div>}
      {gathered.candidates.map((candidate, index) => <article key={index} className="space-y-3 rounded-lg border border-linen-400 p-4"><h3 className="font-semibold">{candidate.title}</h3><p className="text-sm text-ink-500">{candidate.action}</p><blockquote className="border-l-2 border-clay-300 pl-3 text-sm">{candidate.evidence_quote}</blockquote>{candidate.assumptions.length > 0 && <div className="text-sm text-amber-800"><strong>Assumptions to confirm</strong><ul className="list-disc pl-5">{candidate.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul></div>}<Button variant="secondary" disabled={Boolean(pending)} onClick={() => switchEditor(() => { edit(); const { assumptions: _assumptions, ...fields } = candidate; setDraft({ ...fields, source_id: gathered.source_id }); setCriteria(candidate.acceptance_criteria); setDraftAssumptions(candidate.assumptions); setGathered(null); })}>Review draft</Button></article>)}
    </section>}
    {assistance && <AIRequirementReview assistance={assistance} current={assistanceItem} busy={Boolean(pending)}
      onDismiss={() => setAssistance(null)}
      onQuestion={trackQuestion}
      onReanalyze={() => assistanceItem && run(`reanalyze-${assistanceItem.id}`, async () => { const mode = assistance.result.mode; const result = await api.assistRequirement(id, assistanceItem, mode); setAssistance({ item: assistanceItem, result }); }, undefined, false)}
      onRefine={() => switchEditor(() => { const { item, result } = assistance; edit(item); setDraft({ source_id: item.source_id, title: item.title, evidence_quote: item.evidence_quote, priority: item.priority, actor: result.suggestions.actor || item.actor, action: result.suggestions.action || item.action, benefit: result.suggestions.benefit || item.benefit, acceptance_criteria: result.suggestions.acceptance_criteria || item.acceptance_criteria }); setCriteria(result.suggestions.acceptance_criteria || item.acceptance_criteria); setDraftAssumptions(result.suggestions.assumptions || []); setAssistance(null); })}
    />}
      {reviewing && <RequirementForm
        title={`Sign off ${reviewing.reference}: ${reviewing.title}`}
        titleRef={titleRef}
        saving={pending === reviewing.id}
        onSubmit={() => {
          if (reviewIssue) return;
          void run(reviewing.id, () => api.validateBusinessRequirement(id, reviewing, {
            reviewer_role: reviewerRole,
            validation_note: reviewNote,
          }), () => {
            rememberRequirementEditor(editorClient, userId, id, null);
            setReviewing(null);
          });
        }}
      >
        <p className="text-sm text-ink-500">Confirm that the requirement reflects the source, the expected outcome is agreed, and the acceptance criteria can be tested. Your signed-in account is recorded.</p>
        <section className="space-y-3 rounded-lg border border-linen-400 bg-linen-50 p-4" aria-label="Requirement being signed off">
          <p className="text-xs text-ink-500">Reviewing revision {reviewing.revision} · {priorities[reviewing.priority]}</p>
          <p className="text-sm leading-6">As a {reviewing.actor}, I want to {reviewing.action}, so that {reviewing.benefit}.</p>
          <h3 className="text-sm font-semibold">Acceptance criteria to agree</h3>
          <ul className="list-disc space-y-2 pl-5 text-sm">{reviewing.acceptance_criteria.map((criterion, index) => <li key={index} className="whitespace-pre-wrap">{criterion}</li>)}</ul>
          <h3 className="text-sm font-semibold">Evidence · {sourceNames.get(reviewing.source_id) || "Source unavailable"}</h3>
          <blockquote className="whitespace-pre-wrap border-l-2 border-clay-300 pl-3 text-sm leading-6 text-ink-500">{reviewing.evidence_quote}</blockquote>
        </section>
        <SignOffDecisions requirementId={reviewing.id} decisions={detail.decisions || []} />
        {reviewIssue && <div role="alert" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><p>{reviewIssue}</p>{currentReview && currentReview.revision !== reviewing.revision && <Button variant="secondary" size="sm" disabled={Boolean(pending)} onClick={() => setReviewing(currentReview)}>Review current version</Button>}</div>}
        <Field label="Review capacity"><select className={inputStyle} value={reviewerRole} onChange={event => setReviewerRole(event.target.value)}>{["Product Owner", "Business Stakeholder", "Technical Business Analyst", "DTL"].map(role => <option key={role}>{role}</option>)}</select></Field>
        <Field label="Sign-off note"><RequirementTextarea required minLength={10} maxLength={4000} className={inputStyle} value={reviewNote} onChange={event => setReviewNote(event.target.value)} placeholder="What was confirmed, and with whom?" /></Field>
        <div className="flex flex-wrap gap-2"><Button type="submit" pending={pending === reviewing.id} disabled={Boolean(pending) || Boolean(reviewIssue)}>Sign off requirement</Button><Button variant="ghost" disabled={Boolean(pending)} onClick={() => cancelEditor(() => setReviewing(null))}>Cancel</Button></div>
      </RequirementForm>}
      {showForm && <RequirementForm
        title={editing ? "Edit requirement" : "Gather a requirement"}
        titleRef={titleRef}
        saving={pending === "requirement"}
        onSubmit={() => void saveDraft()}
      >
        {dirty && <p role="status" className="text-xs text-amber-800">Unsaved changes · Kept in this tab while you browse. Save before refreshing or closing.</p>}
        {draftAssumptions.length > 0 && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><strong>Resolve these assumptions while reviewing</strong><ul className="list-disc pl-5">{draftAssumptions.map((item, index) => <li key={index}>{item}<Button size="sm" variant="ghost" onClick={() => trackQuestion(item, editing?.id || null)}>Track assumption</Button></li>)}</ul></div>}
        {editing && editOutdated && <div role="alert" className="space-y-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <p>{currentEdit ? `You started from revision ${editing.revision}; revision ${currentEdit.revision} is now saved.` : "This requirement is no longer available."} Your edits are preserved. Copy any wording you want to keep before loading another version.</p>
          {currentEdit && <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={event => openHistory(editing.id, event.currentTarget)}>Compare change history</Button><Button size="sm" variant="secondary" disabled={Boolean(pending)} onClick={() => switchEditor(() => edit(currentEdit))}>Load latest saved version</Button></div>}
        </div>}
        {editing?.status === "validated" && <p className="text-sm text-amber-700">Saving changes resets validation and removes the existing user story. Review the updated requirement again.</p>}
        <Field label="Evidence source">
          <select
            ref={draftSource}
            required
            value={draft.source_id}
            onChange={event => setDraft({ ...draft, source_id: event.target.value, evidence_quote: "" })}
            className={inputStyle}
          >
            {detail.sources.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </Field>
        {source.isFetching && !source.data && <p role="status">Loading source…</p>}
        {source.isError && !source.isFetching && <>
          <ErrorMessage error={source.error} />
          <Button size="sm" variant="secondary" disabled={Boolean(pending)} onClick={() => {
            draftSource.current?.focus({ preventScroll: true });
            draftSource.current?.scrollIntoView({ block: "start" });
            void source.refetch();
          }}>Retry loading source</Button>
        </>}
        {source.data?.content && <details className="rounded-lg bg-linen-100 p-3" open>
          <summary className="cursor-pointer text-sm font-medium">Read source and copy an exact excerpt</summary>
          <pre
            role="region"
            aria-label="Original evidence text"
            tabIndex={0}
            className="mt-3 max-h-[min(13rem,55dvh)] scroll-mt-20 scroll-mb-4 overflow-auto whitespace-pre-wrap break-words rounded font-sans text-sm leading-6 text-ink-500 lg:scroll-mt-5"
          >{source.data.content}</pre>
        </details>}
        <p id="draft-evidence-help" className="text-xs text-ink-500">Evidence: {evidenceBounds.length.toLocaleString()} / 4,000 characters. Use at least 10 characters from the original source.</p>
        <Field label="Exact evidence excerpt"><textarea required aria-describedby="draft-evidence-help" aria-invalid={Boolean(draft.evidence_quote) && !evidenceBounds.valid} rows={3} className={inputStyle} value={draft.evidence_quote} onChange={event => setDraft({ ...draft, evidence_quote: event.target.value })} /></Field>
        <Field label="Requirement title"><RequirementInput required maxLength={200} className={inputStyle} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></Field>
        <div className="grid gap-4 md:grid-cols-2"><Field label="As a… (stakeholder or user role)"><RequirementInput maxLength={200} className={inputStyle} value={draft.actor} onChange={event => setDraft({ ...draft, actor: event.target.value })} placeholder="finance analyst" /></Field><Field label="Priority"><select className={inputStyle} value={draft.priority} onChange={event => setDraft({ ...draft, priority: event.target.value as RequirementPriority })}>{Object.entries(priorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field></div>
        <Field label="I want to… (required capability)"><RequirementTextarea maxLength={4000} className={inputStyle} value={draft.action} onChange={event => setDraft({ ...draft, action: event.target.value })} /></Field>
        <Field label="So that… (business outcome)"><RequirementTextarea maxLength={4000} className={inputStyle} value={draft.benefit} onChange={event => setDraft({ ...draft, benefit: event.target.value })} /></Field>
        <AcceptanceCriteriaEditor invalidIndex={parsedCriteria.invalidIndex} criteria={criteria} issue={parsedCriteria.issue} count={parsedCriteria.criteria.length} onChange={setCriteria} />
        <div className="flex gap-2"><Button type="submit" pending={pending === "requirement"} disabled={Boolean(pending) || editOutdated || source.isError || !evidenceBounds.valid || Boolean(parsedCriteria.issue)}>Save draft</Button><Button variant="ghost" disabled={Boolean(pending)} onClick={() => cancelEditor(() => setShowForm(false))}>Cancel</Button></div>
      </RequirementForm>}

        {visibleItems.length === 0 && <div className={`${panelStyle} py-10 text-center`}><FileText className="mx-auto text-ink-300" /><h3 className="mt-3 font-semibold">{detail.requirements.length ? "No requirements match this view" : "Give the business need a clear shape"}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-500">{detail.requirements.length ? "Try a different search or show all work." : "Explore your material, capture an outcome, or start with a question. Your evidence and decisions will stay connected here."}</p>{detail.requirements.length > 0 && <Button className="mt-4" variant="secondary" onClick={() => { setFilters(allRequirements); focusFilter(requirementSearch.current); }}>Show all requirements</Button>}</div>}
        {displayedItems.map(row => <RequirementCard key={row.id} item={row} blocked={blockedIds.has(row.id)} sourceTitle={sourceNames.get(row.source_id) || "Source unavailable"} canAI={canAI} canCopyStory={canDeliverSnapshot} busy={Boolean(pending)} pending={pending}
          titleRef={title => {
            if (!title || nextRequirement.current !== row.id) return;
            nextRequirement.current = null;
            title.focus({ preventScroll: true });
            title.scrollIntoView({ block: "start" });
          }}
          onDecisions={() => openDecisions(row.id)}
          onEvidence={() => jumpToSource(row.source_id, { quote: row.evidence_quote, reference: row.reference })}
          onEdit={() => switchEditor(() => edit(row))}
          onHistory={trigger => openHistory(row.id, trigger)}
          onReview={() => run(`review-${row.id}`, async () => { setAssistance(null); setAssistance({ item: row, result: await api.assistRequirement(id, row, "review") }); }, undefined, false)}
          onSignOff={() => signOff(row)}
          onCreateStory={() => run(row.id, () => api.createRequirementStory(id, row))}
          onCopyStory={() => canDeliverSnapshot && run(`copy-${row.id}`, () => navigator.clipboard.writeText(requirementStoryText(detail, row)), () => setNotice("Copied user story."), false)}
          onRefine={() => run(`refine-${row.id}`, async () => { setAssistance(null); setAssistance({ item: row, result: await api.assistRequirement(id, row, "story") }); }, undefined, false)}
        />)}
        {visibleItems.length > 20 && <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-xs text-ink-500">Showing {displayedItems.length} of {visibleItems.length} matching requirements. Search and filters cover all saved work.</p>
          {remaining > 0 && <Button variant="secondary" onClick={showMore}>Show {remaining} more {remaining === 1 ? "requirement" : "requirements"}</Button>}
        </div>}
      </section>
    </div>
  </PageFrame>;
}
