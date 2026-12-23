"use client";

import { useRef, useState, type RefCallback } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import type { GatherSuggestions, RequirementCandidate } from "@/lib/requirements-types";
import { controlScrollMargins, keepControlInView, panelStyle } from "./fields";

type Exploration = { sourceId: string; passage: boolean } & (
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; result: GatherSuggestions }
);

export function useEvidenceExploration(workspaceId: string) {
  const [exploration, setExploration] = useState<Exploration | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusRequested = useRef(false);

  async function explore(sourceId: string, trigger: HTMLButtonElement, excerpt?: string) {
    if (exploration?.state === "loading") return;
    const request = { sourceId, passage: excerpt !== undefined };
    opener.current = trigger;
    focusRequested.current = true;
    setExploration({ ...request, state: "loading" });
    try {
      const result = await api.gatherRequirements(workspaceId, sourceId, excerpt);
      setExploration({ ...request, state: "ready", result });
    } catch (error) {
      setExploration({ ...request, state: "error", message: requirementErrorMessage(error) });
    }
  }

  function headingRef(node: HTMLHeadingElement | null) {
    if (!node || !focusRequested.current) return;
    focusRequested.current = false;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "start" });
  }

  function close(restoreFocus: boolean) {
    if (!exploration || exploration.state === "loading") return;
    const trigger = opener.current;
    opener.current = null;
    setExploration(null);
    if (restoreFocus) {
      const target = trigger?.isConnected && !trigger.disabled ? trigger : searchRef.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    }
  }

  const pending = exploration?.state === "loading"
    ? exploration.passage ? "passage" : `gather-${exploration.sourceId}`
    : "";
  return { exploration, explore, headingRef, searchRef, opener, close, pending };
}

interface ExplorationPanelProps {
  exploration: Exploration;
  sourceTitle: string;
  headingRef: RefCallback<HTMLHeadingElement>;
  busy: boolean;
  onDismiss: () => void;
  onQuestion: (question: string) => void;
  onReview: (candidate: RequirementCandidate) => void;
}

function summary(result: GatherSuggestions) {
  const drafts = result.candidates.length;
  const questions = result.questions.length;
  return `${drafts} ${drafts === 1 ? "draft" : "drafts"} · ${questions} ${questions === 1 ? "question" : "questions"}`;
}

export function ExplorationPanel({ exploration, sourceTitle, headingRef, busy, onDismiss, onQuestion, onReview }: ExplorationPanelProps) {
  const result = exploration.state === "ready" ? exploration.result : null;
  const passage = exploration.passage || result?.scope === "excerpt";
  return (
    <section
      className={`${panelStyle} ${controlScrollMargins} min-w-0 space-y-4 [overflow-wrap:anywhere]`}
      aria-label="AI gathering suggestions"
      onFocus={keepControlInView}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-8">
            AI gathering suggestions
          </h2>
          <p role="status" aria-atomic="true" className="text-sm font-medium text-ink-600">
            {exploration.state === "loading" ? passage ? "Exploring the selected passage…" : "Exploring the source…"
              : result ? summary(result) : "Couldn’t explore this material"}
          </p>
        </div>
        {exploration.state !== "loading" && <Button variant="ghost" onClick={onDismiss}>
          {result ? "Dismiss suggestions" : "Back to evidence"}
        </Button>}
      </div>
      {exploration.state === "error" && <p role="alert" className="rounded-lg border border-rust-400/30 bg-rust-400/10 p-3 text-sm text-rust-600">
        {exploration.message}
      </p>}
      <p className="text-sm text-ink-500">{sourceTitle}{result && ` · ${result.model}`}</p>
      {result && <>
        {passage && <p className="text-sm text-ink-500">These suggestions cover only your selected passage. Explore other passages to review the rest of the source.</p>}
        {result.source_truncated && <p className="text-sm text-amber-800">Only part of this source fit in the analysis. Review the full source for missing requirements.</p>}
        {result.discarded_candidates > 0 && <p className="text-sm text-amber-800">
          {result.discarded_candidates === 1 ? "1 suggestion was excluded" : `${result.discarded_candidates} suggestions were excluded`} because the evidence could not be matched to the source.
        </p>}
        {!result.candidates.length && <p className="text-sm">No verifiable requirements were found. You can gather a requirement manually.</p>}
        {result.questions.length > 0 && <div className="space-y-2">
          <h3 className="text-sm font-semibold">Questions for stakeholders</h3>
          <ul className="divide-y divide-linen-300">
            {result.questions.map((question, index) => <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{question}</span>
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`Track question · ${question}`} onClick={() => onQuestion(question)}>Track question</Button>
            </li>)}
          </ul>
        </div>}
        {result.candidates.map((candidate, index) => <article key={index} className="space-y-3 rounded-lg border border-linen-400 p-4">
          <h3 className="font-semibold">{candidate.title}</h3>
          <p className="text-sm text-ink-500">{candidate.action}</p>
          <blockquote className="whitespace-pre-wrap border-l-2 border-clay-300 pl-3 text-sm">{candidate.evidence_quote}</blockquote>
          {candidate.assumptions.length > 0 && <div className="text-sm text-amber-800">
            <strong>Assumptions to confirm</strong>
            <ul className="list-disc pl-5">{candidate.assumptions.map((assumption, i) => <li key={i}>{assumption}</li>)}</ul>
          </div>}
          <Button variant="secondary" disabled={busy} aria-label={`Review draft · ${candidate.title}`} onClick={() => onReview(candidate)}>Review draft</Button>
        </article>)}
      </>}
    </section>
  );
}
