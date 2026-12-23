"use client";

import { RequirementTextarea, RequirementInput } from "./BoundedText";

import { controlScrollMargins, inputStyle, keepControlInView } from "./fields";
import { currentScopeBlockers, decisionRegisterPage, filterDecisions, type DecisionFilter } from "@/lib/requirement-workspace";
import { requirementErrorMessage } from "@/lib/requirement-errors";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { captureRequirementDraftSave, readRequirementDecisionDraft, rememberRequirementDecisionDraft } from "@/lib/requirement-editor-cache";
import { Button, ConfirmDialog } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import type { BusinessRequirement, RequirementDecision } from "@/lib/requirements-types";

const batchSize = 20;

type DecisionRequest = { id: string; includeRecorded?: boolean };
type Editor = "question" | "answer";
type SaveFeedback =
  | { state: "saving"; editor: Editor }
  | { state: "error"; editor: Editor; message: string }
  | { state: "saved"; editor: Editor; scope: string | null; refreshInterrupted: boolean };
type Transition = { editor: Editor; apply: () => void };

function focusTarget(node: HTMLElement, block: "start" | "center") {
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block });
}

export function DecisionLog({ workspaceId, userId, requirements, decisions, open, onToggle, scope, onScopeChange, seed, onSeedUsed, onSaved, refreshFailed, pending, onPendingChange, onFindRequirements, decisionRequest }: {
  workspaceId: string; userId: string; requirements: BusinessRequirement[]; decisions: RequirementDecision[];
  open: boolean; onToggle: () => void;
  pending: boolean; onPendingChange: (pending: boolean) => void;
  onFindRequirements: (requirementId: string | null) => void;
  scope: string; onScopeChange: (value: string) => void;
  decisionRequest?: DecisionRequest | null;
  seed: { question: string; requirementId: string | null } | null;
  onSeedUsed: () => void; onSaved: () => Promise<unknown>; refreshFailed: boolean;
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
  const [feedback, setFeedback] = useState<SaveFeedback | null>(null);
  const announced = useRef<SaveFeedback | null>(null);
  const [filters, setFilters] = useState<{ request?: DecisionRequest | null; view: DecisionFilter; search: string }>({ view: "open", search: "" });
  const { view, search }: { view: DecisionFilter; search: string } = filters.request === decisionRequest
    ? filters
    : { view: decisionRequest?.includeRecorded ? "all" : "open", search: "" };
  const [registerWindow, setRegisterWindow] = useState({ key: "", limit: batchSize, request: decisionRequest });
  const searchInput = useRef<HTMLInputElement>(null);
  const nextQuestion = useRef<string | null>(null);
  const filtered = Boolean(search || scope || view !== "open");
  const hasQuestion = Boolean(question || owner || requirementId || !blocking);
  const hasAnswer = Boolean(resolving && resolution);
  useEffect(() => {
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasQuestion || hasAnswer ? { question, owner, requirementId, blocking, resolving, resolution } : null);
  }, [client, userId, workspaceId, hasQuestion, hasAnswer, question, owner, requirementId, blocking, resolving, resolution]);
  useEffect(() => {
    if (!seed || pending) return;
    const apply = () => {
      dismissError("question");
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
  function dismissError(editor: Editor) {
    setFeedback(current => current?.state === "error" && current.editor === editor ? null : current);
  }
  function clearQuestion() {
    dismissError("question");
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasAnswer ? { question: "", owner: "", requirementId: "", blocking: true, resolving, resolution } : null);
    setQuestion(""); setOwner(""); setRequirementId(""); setBlocking(true);
  }
  function clearAnswer() {
    dismissError("answer");
    rememberRequirementDecisionDraft(client, userId, workspaceId, hasQuestion ? { question, owner, requirementId, blocking, resolving: "", resolution: "" } : null);
    setResolving(""); setResolution("");
  }
  function changeAnswer(id: string) {
    const apply = () => {
      dismissError("answer");
      destination.current = id ? "answer" : { returnTo: resolving };
      setResolving(id);
      setResolution("");
    };
    if (hasAnswer) setTransition({ editor: "answer", apply });
    else apply();
  }
  async function save(editor: Editor, scope: string | null, operation: () => Promise<unknown>) {
    if (pending) return;
    const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "decision");
    onPendingChange(true);
    setFeedback({ state: "saving", editor });
    try {
      try {
        await operation();
      } catch (caught) {
        if (caught instanceof APIError && caught.status === 409) {
          await onSaved().catch(() => undefined);
        }
        setFeedback({ state: "error", editor, message: requirementErrorMessage(caught) });
        return;
      }
      const submittedDraft = isCurrent();
      if (submittedDraft) {
        if (editor === "answer") clearAnswer();
        else clearQuestion();
      }
      const refreshInterrupted = await onSaved().then(() => false, () => true);
      setFeedback(submittedDraft ? { state: "saved", editor, scope, refreshInterrupted } : null);
    } finally {
      onPendingChange(false);
    }
  }

  function feedbackRef(node: HTMLDivElement | null) {
    if (!node || !feedback || announced.current === feedback) return;
    const first = feedback.state === "saving" || announced.current?.state !== "saving";
    announced.current = feedback;
    if (first) focusTarget(node, "start");
    else if (node.ownerDocument.activeElement === node) node.scrollIntoView({ block: "start" });
  }

  const outstanding = useMemo(() => decisions.filter(item => item.status === "open"), [decisions]);
  const editing = useMemo(() => resolving ? outstanding.find(item => item.id === resolving) : undefined, [resolving, outstanding]);
  const closedAnswer = hasAnswer && !editing;
  const suggested = decisionRequest?.id && outstanding.some(item => item.id === decisionRequest.id) ? decisionRequest.id : "";
  const visibleDecisions = useMemo(() => {
    if (!open) return [];
    const matching = filterDecisions(decisions, view, search, "", scope, requirements);
    return suggested ? matching.sort((left, right) => Number(right.id === suggested) - Number(left.id === suggested)) : matching;
  }, [open, decisions, view, search, scope, suggested, requirements]);
  const requirementNames = useMemo(() => new Map(requirements.map(item => [item.id, `${item.reference}${item.priority === "wont" ? " · Not this time" : ""}`])), [requirements]);
  const blockers = useMemo(() => outstanding.filter(item => item.blocking).length, [outstanding]);
  const currentBlockers = useMemo(() => currentScopeBlockers(requirements, decisions).length, [requirements, decisions]);
  const windowKey = JSON.stringify([view, search, scope]);
  const limit = registerWindow.key === windowKey && registerWindow.request === decisionRequest ? registerWindow.limit : batchSize;
  const { records: displayedDecisions, shown, outside, nextId } = useMemo(
    () => decisionRegisterPage(visibleDecisions, limit, open ? editing : undefined),
    [visibleDecisions, limit, open, editing],
  );

  function showMore() {
    if (!nextId) return;
    nextQuestion.current = nextId;
    setRegisterWindow({ key: windowKey, limit: limit + batchSize, request: decisionRequest });
  }

  function resetFilters() {
    setFilters({ request: decisionRequest, view: "open", search: "" });
    onScopeChange("");
    setRegisterWindow({ key: "", limit: batchSize, request: decisionRequest });
    if (searchInput.current) focusTarget(searchInput.current, "center");
  }

  function editorRef(editor: Editor) {
    return (label: HTMLLabelElement | null) => {
      if (!label?.control || destination.current !== editor) return;
      destination.current = null;
      focusTarget(label.control, "center");
    };
  }

  function questionRef(id: string) {
    return (node: HTMLHeadingElement | null) => {
      if (!node) return;
      if (nextQuestion.current === id) nextQuestion.current = null;
      else if (id === suggested && decisionRequest && lastRequest.current !== decisionRequest) lastRequest.current = decisionRequest;
      else return;
      focusTarget(node, "start");
    };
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
    return (
      <a
        href={requirementId ? `#requirement-${encodeURIComponent(requirementId)}` : "#requirement-list"}
        onClick={() => onFindRequirements(requirementId)}
        className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-clay-700 underline underline-offset-2 sm:min-h-8"
      >
        {requirementId ? `Find ${requirementNames.get(requirementId)}` : "View initiative requirements"}
      </a>
    );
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
    {feedback && <div
      ref={feedbackRef}
      role={feedback.state === "error" ? "alert" : "status"}
      aria-atomic="true"
      tabIndex={-1}
      className={`mt-4 scroll-mt-20 space-y-1 rounded-lg border p-3 text-sm lg:scroll-mt-5 ${
        feedback.state === "error" ? "border-rust-400/30 bg-rust-400/10 text-rust-600"
          : feedback.state === "saving" ? "border-linen-400 bg-linen-50 text-ink-600"
          : "border-moss-500/30 bg-moss-500/10 text-ink-700"
      }`}
    >
      {feedback.state === "saving" && (feedback.editor === "question" ? "Tracking question…" : "Recording decision…")}
      {feedback.state === "error" && <>
        <p>{feedback.message}</p>
        {open && <a
          className="inline-flex min-h-11 items-center rounded-sm font-medium underline underline-offset-2 sm:min-h-8"
          href={`#decision-${feedback.editor}`}
        >{feedback.editor === "question" ? "Review question" : closedAnswer ? "Review unsubmitted notes" : "Review answer"}</a>}
      </>}
      {feedback.state === "saved" && <>
        <p>{feedback.editor === "question"
          ? "Question tracked. Follow up with the answer owner directly. No notification was sent."
          : "Decision recorded. Check the affected requirements and acceptance criteria. Their wording is unchanged. Previous sign-off is not restored."}</p>
        {refreshFailed ? <p>Refresh the initiative to see the latest changes. Do not submit again.</p>
          : feedback.refreshInterrupted && <p>The automatic refresh was interrupted. Your submission was saved.</p>}
        {affectedRequirementsLink(feedback.scope)}
      </>}
    </div>}
    {open && <div id="decision-content" className="mt-5 space-y-5">
      <form
        className="grid gap-3 rounded-lg bg-linen-100 p-4"
        onSubmit={event => {
          event.preventDefault();
          const scope = requirementId || null;
          void save("question", scope, () => api.addRequirementDecision(workspaceId, {
            question, owner_role: owner, requirement_id: scope, blocking,
          }));
        }}
      >
        <h3 className="text-sm font-semibold">Raise a business question</h3>
        {hasQuestion && <p role="status" className="text-xs text-amber-800">Unsaved question · Kept in this tab while you browse.</p>}
        <fieldset disabled={pending} className="contents">
        <label ref={editorRef("question")} className="space-y-1 text-sm">Question or assumption to resolve<RequirementTextarea id="decision-question" className={inputStyle} required minLength={10} maxLength={4000} value={question} onChange={event => setQuestion(event.target.value)} /></label>
        <div className="grid gap-3 md:grid-cols-2"><label className="space-y-1 text-sm">Who needs to provide the answer?<RequirementInput className={inputStyle} required maxLength={200} placeholder="For example: Procurement lead" value={owner} onChange={event => setOwner(event.target.value)} /></label>
        <label className="space-y-1 text-sm">Affected scope<select className={inputStyle} value={requirementId} onChange={event => setRequirementId(event.target.value)}><option value="">Whole initiative</option>{requirements.map(item => <option key={item.id} value={item.id}>{item.reference} · {item.title}</option>)}</select></label></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={blocking} onChange={event => setBlocking(event.target.checked)} />Must be answered before sign-off</label>
        {blocking && <p className="text-xs text-amber-800">This reopens affected requirements and withdraws their current stories. Recording an answer will still require a new sign-off.</p>}
        <p className="text-xs text-ink-500">The answer owner is recorded for follow-up; this does not send a notification or grant access.</p>
        <Button type="submit" className="justify-self-start" pending={pending} disabled={pending}>Track question</Button>
        {hasQuestion && <Button variant="ghost" disabled={pending} onClick={() => setTransition({ editor: "question", apply: () => { destination.current = "question"; clearQuestion(); } })}>Discard question draft</Button>}
        </fieldset>
      </form>
      {closedAnswer && <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm">
        <p>The question for your unsaved answer is no longer open. Copy any useful notes before discarding this draft.</p>
        <textarea id="decision-answer" ref={node => {
          if (node && destination.current === "answer") {
            destination.current = null;
            focusTarget(node, "center");
          }
        }} aria-label="Unsubmitted decision notes" readOnly className={inputStyle} value={resolution} />
        <Button variant="ghost" disabled={pending} onClick={() => setTransition({ editor: "answer", apply: () => { destination.current = { returnTo: resolving }; clearAnswer(); } })}>Discard answer draft</Button>
      </div>}
      <h3 id="business-decisions" ref={registerRef} tabIndex={-1} className="scroll-mt-20 rounded-md font-semibold text-ink-700 lg:scroll-mt-5">Decision register</h3>
      <div className="space-y-3 rounded-lg border border-linen-400 bg-linen-100 p-4">
        <div>
          <label className="block text-xs font-medium text-ink-600">
            Search decisions
            <input
              ref={searchInput}
              type="search"
              aria-describedby="decision-search-help"
              className={`${inputStyle} min-h-11 font-normal`}
              placeholder="Search the full register"
              value={search}
              onChange={event => setFilters({ request: decisionRequest, view, search: event.target.value })}
            />
          </label>
          <p id="decision-search-help" className="mt-1 text-xs text-ink-500">Search questions, owners, answers and linked requirements.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="min-w-0 text-xs font-medium text-ink-600">
            Show decisions
            <select
              className={`${inputStyle} min-h-11 font-normal`}
              value={view}
              onChange={event => setFilters({ request: decisionRequest, view: event.target.value as DecisionFilter, search })}
            >
              <option value="open">Open questions</option>
              <option value="current">Current delivery blockers</option>
              <option value="blocking">All sign-off blockers</option>
              <option value="exploratory">Exploratory questions</option>
              <option value="recorded">Recorded decisions</option>
              <option value="all">All questions & decisions</option>
            </select>
          </label>
          <label className="min-w-0 text-xs font-medium text-ink-600">
            Decisions affecting
            <select className={`${inputStyle} min-h-11 font-normal`} value={scope} onChange={event => onScopeChange(event.target.value)}>
              <option value="">All requirements</option>
              {requirements.map(item => <option key={item.id} value={item.id}>{item.reference} · {item.title}</option>)}
            </select>
          </label>
        </div>
        {view === "open" && <p className="text-xs text-ink-500">{suggested ? "The suggested question appears first when it matches this view. Other blocking questions follow in recorded order." : "Questions blocking sign-off appear first. Each group keeps its recorded order."}</p>}
        {scope && <p className="text-xs text-ink-500">Includes whole-initiative questions and decisions, which also affect this requirement.</p>}
        {view === "current" && <p className="text-xs text-ink-500">Includes current delivery and scope needing confirmation. Questions linked only to deferred requirements are excluded.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linen-400 pt-3">
          <p role="status" className="text-sm font-medium text-ink-600">
            {!decisions.length ? "No business questions are tracked yet."
              : !visibleDecisions.length ? "No questions or decisions match this view."
              : `Showing ${shown} of ${visibleDecisions.length} matching ${visibleDecisions.length === 1 ? "record" : "records"}.`}
          </p>
          {filtered && <Button size="sm" variant="secondary" onClick={resetFilters}>Reset decision filters</Button>}
        </div>
        {editing && <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-600">
          <span>{outside ? "Your answer is outside these filters." : "Your answer stays visible while you filter."}</span>
          {!pending && <a href="#decision-answer" className="inline-flex min-h-11 items-center rounded-sm font-medium text-clay-700 underline underline-offset-2 sm:min-h-8">Resume answer</a>}
        </div>}
      </div>
      {displayedDecisions.map(item => <article
        key={item.id}
        aria-labelledby={`decision-${item.id}-question`}
        className={`space-y-3 rounded-lg border p-4 ${item.id === suggested ? "border-clay-400 bg-linen-50" : "border-linen-400"}`}
      >
        {outside && item.id === resolving && <p className="text-xs font-semibold text-amber-800">Outside these filters</p>}
        {item.id === suggested && <p className="text-xs font-semibold text-clay-700">Suggested business question</p>}
        <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-500"><span>{item.requirement_id ? requirementNames.get(item.requirement_id) || "Requirement unavailable" : "Whole initiative"} · {item.owner_role}</span><span>{item.status === "resolved" ? "Decision recorded" : item.blocking ? "Blocks sign-off" : "Exploratory"}</span></div>
        <h4
          id={`decision-${item.id}-question`}
          tabIndex={-1}
          ref={questionRef(item.id)}
          className="scroll-mt-40 whitespace-pre-wrap rounded-sm text-sm font-semibold leading-6 text-ink-700 lg:scroll-mt-24"
        >{item.question}</h4>
        <div>{affectedRequirementsLink(item.requirement_id)}</div>
        {item.status === "resolved" ? <><p className="whitespace-pre-wrap text-sm text-ink-600">{item.resolution}</p><p className="text-xs text-ink-400">Recorded by {item.resolved_by || "Former member"} · {formatLocalDateTime(item.resolved_at!)}</p></> : resolving === item.id ? <form
          className="space-y-3"
          onSubmit={event => {
            event.preventDefault();
            void save("answer", item.requirement_id, () => api.resolveRequirementDecision(workspaceId, item.id, resolution));
          }}
        >
          {hasAnswer && <p role="status" className="text-xs text-amber-800">Unsaved answer · Kept in this tab while you browse.</p>}
          <label ref={editorRef("answer")} className="block space-y-1 text-sm">
            Decision and rationale
            <RequirementTextarea
              disabled={pending}
              required
              rows={3}
              id="decision-answer"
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
      {nextId && <Button className="w-full sm:w-auto" variant="secondary" onClick={showMore}>Show more records</Button>}
    </div>}
  </section>;
}
