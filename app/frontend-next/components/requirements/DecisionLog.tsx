"use client";

import { RequirementTextarea, RequirementInput } from "./BoundedText";

import { controlScrollMargins, inputStyle, keepControlInView } from "./fields";
import { currentScopeBlockers, decisionWindow, filterDecisions, type DecisionFilter } from "@/lib/requirement-workspace";
import { requirementErrorMessage } from "@/lib/requirement-errors";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { captureRequirementDraftSave, readRequirementDecisionDraft, rememberRequirementDecisionDraft } from "@/lib/requirement-editor-cache";
import { Button, ConfirmDialog } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import type { BusinessRequirement, RequirementDecision } from "@/lib/requirements-types";

type DecisionRequest = { id: string; includeRecorded?: boolean };
type Editor = "question" | "answer";
type Transition = { editor: Editor; apply: () => void };

function focusTarget(node: HTMLElement, block: "start" | "center") {
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block });
}

export function DecisionLog({ workspaceId, userId, requirements, decisions, open, onToggle, scope, onScopeChange, seed, onSeedUsed, onSaved, pending, onPendingChange, onFindRequirements, decisionRequest }: {
  workspaceId: string; userId: string; requirements: BusinessRequirement[]; decisions: RequirementDecision[];
  open: boolean; onToggle: () => void;
  pending: boolean; onPendingChange: (pending: boolean) => void;
  onFindRequirements: (requirementId: string | null) => void;
  scope: string; onScopeChange: (value: string) => void;
  decisionRequest?: DecisionRequest | null;
  seed: { question: string; requirementId: string | null } | null;
  onSeedUsed: () => void; onSaved: () => Promise<unknown>;
}) {
  const client = useQueryClient();
  const [restored] = useState(() => readRequirementDecisionDraft(client, userId, workspaceId));
  const [transition, setTransition] = useState<Transition | null>(null);
  const destination = useRef<Editor | { returnTo: string } | null>(null);
  const lastRequest = useRef<DecisionRequest | null>(null);
  const [question, setQuestion] = useState(restored?.question || "");
  const [owner, setOwner] = useState(restored?.owner || "");
  const [requirementId, setRequirementId] = useState(restored?.requirementId || "");
  const [blocking, setBlocking] = useState(restored?.blocking ?? true);
  const [resolving, setResolving] = useState(restored?.resolving || "");
  const [resolution, setResolution] = useState(restored?.resolution || "");
  const [error, setError] = useState("");
  const [recordedScope, setRecordedScope] = useState<string | null | undefined>(undefined);
  const [filters, setFilters] = useState<{ request?: DecisionRequest | null; view: DecisionFilter; search: string }>({ view: "open", search: "" });
  const { view, search }: { view: DecisionFilter; search: string } = filters.request === decisionRequest
    ? filters
    : { view: decisionRequest?.includeRecorded ? "all" : "open", search: "" };
  const [registerWindow, setRegisterWindow] = useState({ key: "", limit: 20 });
  const hasQuestion = Boolean(question || owner || requirementId || !blocking);
  const hasAnswer = Boolean(resolving && resolution);
  useEffect(() => {
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasQuestion || hasAnswer ? { question, owner, requirementId, blocking, resolving, resolution } : null);
  }, [client, userId, workspaceId, hasQuestion, hasAnswer, question, owner, requirementId, blocking, resolving, resolution]);
  useEffect(() => {
    if (!seed || pending) return;
    const apply = () => {
      destination.current = "question";
      setQuestion(seed.question);
      setRequirementId(seed.requirementId || "");
      setOwner("");
      setBlocking(true);
    };
    if (hasQuestion) setTransition({ editor: "question", apply });
    else apply();
    onSeedUsed();
  }, [seed, onSeedUsed, pending, hasQuestion]);
  function clearQuestion() {
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasAnswer ? { question: "", owner: "", requirementId: "", blocking: true, resolving, resolution } : null);
    setQuestion(""); setOwner(""); setRequirementId(""); setBlocking(true);
  }
  function clearAnswer() {
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasQuestion ? { question, owner, requirementId, blocking, resolving: "", resolution: "" } : null);
    setResolving(""); setResolution("");
  }
  function changeAnswer(id: string) {
    const apply = () => {
      destination.current = id ? "answer" : { returnTo: resolving };
      setResolving(id);
      setResolution("");
    };
    if (hasAnswer) setTransition({ editor: "answer", apply });
    else apply();
  }
  async function save(operation: () => Promise<unknown>, done: () => void) {
    if (pending) return;
    const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "decision");
    onPendingChange(true); setError(""); setRecordedScope(undefined);
    try { await operation(); if (isCurrent()) done(); await onSaved(); }
    catch (caught) {
      setError(requirementErrorMessage(caught));
      if (caught instanceof APIError && caught.status === 409) {
        await onSaved().catch(() => undefined);
      }
    }
    finally { onPendingChange(false); }
  }
  const outstanding = useMemo(() => decisions.filter(item => item.status === "open"), [decisions]);
  const visibleDecisions = useMemo(() => {
    if (!open) return [];
    const matching = filterDecisions(decisions, view, search, resolving, scope, requirements);
    return decisionRequest?.id ? matching.sort((left, right) => Number(right.id === decisionRequest.id) - Number(left.id === decisionRequest.id)) : matching;
  }, [open, decisions, view, search, resolving, scope, decisionRequest, requirements]);
  const requirementNames = useMemo(() => new Map(requirements.map(item => [item.id, `${item.reference}${item.priority === "wont" ? " · Not this time" : ""}`])), [requirements]);
  const blockers = useMemo(() => outstanding.filter(item => item.blocking).length, [outstanding]);
  const currentBlockers = useMemo(() => currentScopeBlockers(requirements, decisions).length, [requirements, decisions]);
  const windowKey = JSON.stringify([view, search, scope]);
  const limit = registerWindow.key === windowKey ? registerWindow.limit : 20;
  const displayedDecisions = useMemo(() => decisionWindow(visibleDecisions, limit, resolving), [visibleDecisions, limit, resolving]);
  function editorRef(editor: Editor) {
    return (label: HTMLLabelElement | null) => {
      if (!label?.control || destination.current !== editor) return;
      destination.current = null;
      focusTarget(label.control, "center");
    };
  }

  function questionRef(node: HTMLHeadingElement | null) {
    if (!node || !decisionRequest || lastRequest.current === decisionRequest) return;
    lastRequest.current = decisionRequest;
    focusTarget(node, "start");
  }

  function registerRef(node: HTMLHeadingElement | null) {
    if (!node) return;
    const target = destination.current;
    if (target && typeof target === "object" && !displayedDecisions.some(item => item.id === target.returnTo && item.status === "open")) {
      destination.current = null;
      focusTarget(node, "start");
    }
  }

  function answerButtonRef(id: string) {
    return (button: HTMLButtonElement | null) => {
      const target = destination.current;
      if (!button || typeof target !== "object" || target?.returnTo !== id) return;
      destination.current = null;
      focusTarget(button, "center");
    };
  }

  function affectedRequirementsLink(requirementId: string | null) {
    if (requirementId && !requirementNames.has(requirementId)) return null;
    return <a href="#requirement-list" onClick={() => onFindRequirements(requirementId)} className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-clay-700 underline underline-offset-2 sm:min-h-8">{requirementId ? `Find ${requirementNames.get(requirementId)}` : "View initiative requirements"}</a>;
  }
  return <section
    id={open ? undefined : "business-decisions"}
    tabIndex={-1}
    className={`min-w-0 scroll-mt-20 rounded-xl border border-linen-400 bg-white p-4 [overflow-wrap:anywhere] sm:p-5 lg:scroll-mt-5 ${controlScrollMargins}`}
    onFocus={keepControlInView}
    aria-label="Business decision log"
  >
    <ConfirmDialog
      open={Boolean(transition)}
      onOpenChange={open => {
        if (open || !transition) return;
        destination.current = transition.editor;
        setTransition(null);
      }}
      title="Replace unsaved decision work?"
      description={`Your unsaved ${transition?.editor} will be discarded. Saved decisions are unchanged.`}
      cancelLabel="Keep editing"
      confirmLabel="Discard and continue"
      destructive
      pending={pending}
      onConfirm={() => { setTransition(null); transition?.apply(); }}
    />
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-ink-700">Questions & decisions</h2><p className="mt-1 text-xs text-ink-500">{outstanding.length} open · {blockers} blocking · {decisions.length - outstanding.length} decisions recorded</p></div><Button variant="secondary" aria-expanded={open} aria-controls={open ? "decision-content" : undefined} onClick={onToggle}>{open ? "Close decision log" : "Open decision log"}</Button></div>
    {blockers > 0 && <p className="mt-2 text-xs text-amber-800">{currentBlockers} affect current scope or need scope confirmation · {blockers - currentBlockers} relate only to deferred requirements</p>}
    {open && <div id="decision-content" className="mt-5 space-y-5">
      <form className="grid gap-3 rounded-lg bg-linen-100 p-4" onSubmit={event => { event.preventDefault(); void save(() => api.addRequirementDecision(workspaceId, { question, owner_role: owner, requirement_id: requirementId || null, blocking }), clearQuestion); }}>
        <h3 className="text-sm font-semibold">Raise a business question</h3>
        {hasQuestion && <p role="status" className="text-xs text-amber-800">Unsaved question · Kept in this tab while you browse.</p>}
        <fieldset disabled={pending} className="contents">
        <label ref={editorRef("question")} className="space-y-1 text-sm">Question or assumption to resolve<RequirementTextarea className={inputStyle} required minLength={10} maxLength={4000} value={question} onChange={event => setQuestion(event.target.value)} /></label>
        <div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-sm">Who needs to provide the answer?<RequirementInput className={inputStyle} required maxLength={200} placeholder="For example: Procurement lead" value={owner} onChange={event => setOwner(event.target.value)} /></label>
        <label className="space-y-1 text-sm">Affected scope<select className={inputStyle} value={requirementId} onChange={event => setRequirementId(event.target.value)}><option value="">Whole initiative</option>{requirements.map(item => <option key={item.id} value={item.id}>{item.reference} · {item.title}</option>)}</select></label></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={blocking} onChange={event => setBlocking(event.target.checked)} />Must be answered before sign-off</label>
        {blocking && <p className="text-xs text-amber-800">This reopens affected requirements and withdraws their current stories. Recording an answer will still require a new sign-off.</p>}
        <p className="text-xs text-ink-500">The answer owner is recorded for follow-up; this does not send a notification or grant access.</p>
        <Button type="submit" className="justify-self-start" pending={pending} disabled={pending}>Track question</Button>
        {hasQuestion && <Button variant="ghost" disabled={pending} onClick={() => setTransition({ editor: "question", apply: () => { destination.current = "question"; clearQuestion(); } })}>Discard question draft</Button>}
        </fieldset>
      </form>
      {hasAnswer && !outstanding.some(item => item.id === resolving) && <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm">
        <p>The question for your unsaved answer is no longer open. Copy any useful notes before discarding this draft.</p>
        <textarea ref={node => {
          if (node && destination.current === "answer") {
            destination.current = null;
            focusTarget(node, "center");
          }
        }} aria-label="Unsubmitted decision notes" readOnly className={inputStyle} value={resolution} />
        <Button variant="ghost" disabled={pending} onClick={() => setTransition({ editor: "answer", apply: () => { destination.current = { returnTo: resolving }; clearAnswer(); } })}>Discard answer draft</Button>
      </div>}
      {recordedScope !== undefined && <div role="status" className="space-y-2 rounded-lg bg-moss-500/10 p-3 text-sm text-moss-700">
        <p>Decision recorded. Check the affected requirements and acceptance criteria against this answer before signing off. Recording an answer does not update their wording or restore a previous sign-off.</p>
        {affectedRequirementsLink(recordedScope)}
      </div>}
      {error && <p role="alert" className="text-sm text-rust-600">{error}</p>}
      <h3 id="business-decisions" ref={registerRef} tabIndex={-1} className="scroll-mt-20 rounded-md font-semibold text-ink-700 lg:scroll-mt-5">Decision register</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm">Find questions, owners, decisions or requirements<input type="search" className={inputStyle} value={search} onChange={event => setFilters({ request: decisionRequest, view, search: event.target.value })} /></label>
        <label className="space-y-1 text-sm">Show decisions<select className={inputStyle} value={view} onChange={event => setFilters({ request: decisionRequest, view: event.target.value as DecisionFilter, search })}>
          <option value="open">Open questions</option><option value="current">Current delivery blockers</option><option value="blocking">All sign-off blockers</option><option value="exploratory">Exploratory questions</option><option value="recorded">Recorded decisions</option><option value="all">All questions & decisions</option>
        </select></label>
      </div>
      <label className="block space-y-1 text-sm">Decisions affecting<select className={inputStyle} value={scope} onChange={event => onScopeChange(event.target.value)}><option value="">All requirements</option>{requirements.map(item => <option key={item.id} value={item.id}>{item.reference} · {item.title}</option>)}</select></label>
      {view === "open" && <p className="text-xs text-ink-500">{decisionRequest?.id ? "The suggested question appears first when it matches this view. Other blocking questions follow in recorded order." : "Questions blocking sign-off appear first; each group keeps its recorded order."}</p>}
      {scope && <p className="text-xs text-ink-500">Includes whole-initiative questions and decisions, which also affect this requirement.</p>}
      {view === "current" && <p className="text-xs text-ink-500">Includes current delivery and scope needing confirmation. Questions linked only to deferred requirements are excluded.</p>}
      {resolving && <p className="text-xs text-ink-500">The question you are answering stays visible while you filter.</p>}
      {displayedDecisions.map(item => <article
        key={item.id}
        aria-labelledby={`decision-${item.id}-question`}
        className={`space-y-3 rounded-lg border p-4 ${item.id === decisionRequest?.id ? "border-clay-400 bg-linen-50" : "border-linen-400"}`}
      >
        {item.id === decisionRequest?.id && <p className="text-xs font-semibold text-clay-700">Suggested business question</p>}
        <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-500"><span>{item.requirement_id ? requirementNames.get(item.requirement_id) || "Requirement unavailable" : "Whole initiative"} · {item.owner_role}</span><span>{item.status === "resolved" ? "Decision recorded" : item.blocking ? "Blocks sign-off" : "Exploratory"}</span></div>
        <h4
          id={`decision-${item.id}-question`}
          tabIndex={-1}
          ref={item.id === decisionRequest?.id ? questionRef : undefined}
          className="scroll-mt-40 whitespace-pre-wrap rounded-sm text-sm font-semibold leading-6 text-ink-700 lg:scroll-mt-24"
        >{item.question}</h4>
        <div>{affectedRequirementsLink(item.requirement_id)}</div>
        {item.status === "resolved" ? <><p className="whitespace-pre-wrap text-sm text-ink-600">{item.resolution}</p><p className="text-xs text-ink-400">Recorded by {item.resolved_by || "Former member"} · {formatLocalDateTime(item.resolved_at!)}</p></> : resolving === item.id ? <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(() => api.resolveRequirementDecision(workspaceId, item.id, resolution), () => { clearAnswer(); setRecordedScope(item.requirement_id); }); }}>
          {hasAnswer && <p role="status" className="text-xs text-amber-800">Unsaved answer · Kept in this tab while you browse.</p>}
          <label ref={editorRef("answer")} className="block space-y-1 text-sm">
            Decision and rationale
            <RequirementTextarea
              disabled={pending}
              required
              rows={3}
              aria-describedby={`decision-${item.id}-question`}
              minLength={10}
              maxLength={4000}
              className={inputStyle}
              value={resolution}
              onChange={event => setResolution(event.target.value)}
              placeholder="What was decided, with whom, and why?"
            />
          </label>
          <p className="text-xs text-ink-500">Update the requirement separately if its scope changes.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" pending={pending} disabled={pending}>Record decision</Button>
            <Button variant="ghost" disabled={pending} onClick={() => changeAnswer("")}>Cancel</Button>
          </div>
        </form> : <Button
          ref={answerButtonRef(item.id)}
          aria-describedby={`decision-${item.id}-question`}
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() => changeAnswer(item.id)}
        >Record an answer</Button>}
      </article>)}
      {visibleDecisions.length > 20 && <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-xs text-ink-500">Showing {displayedDecisions.length} of {visibleDecisions.length} matching records. Search covers the complete decision register.</p>{displayedDecisions.length < visibleDecisions.length && <Button variant="secondary" onClick={() => setRegisterWindow({ key: windowKey, limit: limit + 20 })}>Show more records</Button>}</div>}
      {!visibleDecisions.length && <p role="status" className="text-sm text-ink-500">{decisions.length ? "No questions or decisions match this view. Change the filter or search to see more." : "No business questions are tracked yet."}</p>}
    </div>}
  </section>;
}
