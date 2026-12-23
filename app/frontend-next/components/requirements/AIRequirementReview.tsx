"use client";

import { useRef, useState, type RefCallback } from "react";
import { Button } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { reviewQuestionDraft } from "@/lib/requirement-review-question";
import { requirementSnapshotsCurrent } from "@/lib/requirement-workspace";
import type { BusinessRequirement, RequirementAssistance } from "@/lib/requirements-types";
import { controlScrollMargins, keepControlInView, panelStyle } from "./fields";

type Mode = RequirementAssistance["mode"];
type Review = { item: BusinessRequirement; mode: Mode } & (
  | { state: "loading"; result?: never }
  | { state: "error"; message: string; result?: RequirementAssistance }
  | { state: "ready"; result: RequirementAssistance }
);

export function useRequirementReview(workspaceId: string, refresh: () => Promise<unknown>) {
  const [review, setReview] = useState<Review | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const focusRequested = useRef(false);

  async function analyze(item: BusinessRequirement, mode: Mode, trigger?: HTMLButtonElement) {
    if (review?.state === "loading") return;
    if (trigger) opener.current = trigger;
    focusRequested.current = true;
    setReview({ item, mode, state: "loading" });
    try {
      const result = await api.assistRequirement(workspaceId, item, mode);
      setReview({ item, mode, state: "ready", result });
    } catch (error) {
      if (error instanceof APIError && error.status === 409) await refresh();
      const previous = !trigger && review?.result ? review : null;
      setReview({
        item: previous?.item ?? item, mode, state: "error",
        message: requirementErrorMessage(error), result: previous?.result,
      });
    }
  }

  function headingRef(heading: HTMLHeadingElement | null) {
    if (!heading || !focusRequested.current) return;
    focusRequested.current = false;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }

  function close(fallback?: HTMLInputElement | null) {
    if (!review || review.state === "loading") return;
    const trigger = opener.current;
    opener.current = null;
    setReview(null);
    if (!fallback) return;
    const target = trigger?.isConnected && !trigger.disabled && trigger.getClientRects().length ? trigger : fallback;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
  }

  const pending = review?.state === "loading"
    ? `${review.mode === "review" ? "review" : "refine"}-${review.item.id}`
    : "";
  return { review, analyze, headingRef, close, opener, pending };
}

interface ReviewProps {
  assistance: Review;
  current?: BusinessRequirement;
  headingRef: RefCallback<HTMLHeadingElement>;
  busy: boolean;
  onDismiss: () => void;
  onReanalyze: () => void;
  onRefine: (item: BusinessRequirement, result: RequirementAssistance) => void;
  onQuestion: (question: string, requirementId: string) => void;
}

function reviewStatus({ state, mode, result }: Review) {
  if (state === "loading") return mode === "review" ? "Reviewing the requirement…" : "Exploring another wording…";
  if (state === "error") return result ? "Couldn’t update the analysis" : "Couldn’t complete the analysis";
  if (mode === "story") return "Suggested wording ready for review";
  const count = result.suggestions.findings?.length ?? 0;
  return `${count} ${count === 1 ? "finding" : "findings"}`;
}

export function AIRequirementReview({ assistance, current, headingRef, busy, onDismiss, onReanalyze, onRefine, onQuestion }: ReviewProps) {
  const { item, mode, result, state } = assistance;
  const suggestions = result?.suggestions;
  const stale = !requirementSnapshotsCurrent(
    [{ id: item.id, revision: result?.base_revision ?? item.revision }],
    current ? [current] : [],
  );
  const unavailable = mode === "story" && (current?.status !== "validated" || current.priority === "wont");
  const disabled = busy || stale;
  return (
    <section
      className={`${panelStyle} ${controlScrollMargins} min-w-0 space-y-4 [overflow-wrap:anywhere]`}
      aria-label="AI requirement review"
      onFocus={keepControlInView}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-8">
            AI {mode === "review" ? "review" : "story refinement"} · {item.reference}
          </h2>
          <p role="status" aria-atomic="true" className="text-sm font-medium text-ink-600">{reviewStatus(assistance)}</p>
        </div>
        {state !== "loading" && <Button variant="ghost" onClick={onDismiss}>
          {result ? "Dismiss review" : "Back to requirement"}
        </Button>}
      </div>
      {state === "error" && <p role="alert" className="rounded-lg border border-rust-400/30 bg-rust-400/10 p-3 text-sm text-rust-600">
        {assistance.message}
      </p>}
      {result && <p className="text-sm text-ink-500">{result.model} · Based on revision {result.base_revision}</p>}
      {stale && state !== "loading" && <div role="status" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
        <p>{current ? "This requirement has changed. Analyze the current version before using suggestions." : "This requirement is no longer available."}</p>
        {current && <Button size="sm" variant="secondary" disabled={busy || unavailable} onClick={onReanalyze}>Analyze current version</Button>}
        {current && unavailable && <p>Story refinement becomes available after the current requirement is in scope and signed off.</p>}
      </div>}
      {result?.input_truncated && <p className="text-sm text-amber-800">This review covers only part of the requirement. Check the complete requirement before making a decision.</p>}
      {result && suggestions?.findings?.map((finding, index) => <div key={index} className="space-y-2 rounded-lg bg-linen-100 p-3 text-sm">
        <h3 className="font-semibold capitalize">{finding.category.replaceAll("_", " ")}</h3>
        <p>{finding.finding}</p>
        <p className="text-ink-600">{finding.question}</p>
        <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Track question · ${finding.question}`} onClick={() => onQuestion(
          reviewQuestionDraft(finding.question, finding.finding, [{ reference: item.reference, revision: result.base_revision }]), item.id,
        )}>Track question</Button>
      </div>)}
      {mode === "review" && suggestions?.findings?.length === 0 && <p className="text-sm">No findings were suggested. Human review and sign-off are still required.</p>}
      {suggestions?.questions?.map((question, index) => <div key={index} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>{question}</p>
        <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Track question · ${question}`} onClick={() => onQuestion(question, item.id)}>Track question</Button>
      </div>)}
      {mode === "story" && result && suggestions && <>
        <p className="text-sm leading-6">As a {suggestions.actor}, I want to {suggestions.action}, so that {suggestions.benefit}.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{suggestions.acceptance_criteria?.map((criterion, index) =>
          <li key={index} className="whitespace-pre-wrap">{criterion}</li>)}</ul>
        {Boolean(suggestions.assumptions?.length) && <div className="space-y-2 text-sm text-amber-800">
          <h3 className="font-semibold">Assumptions to confirm</h3>
          <ul className="space-y-2">{suggestions.assumptions?.map((assumption, index) => <li key={index} className="flex flex-wrap items-center justify-between gap-2">
            <span>{assumption}</span>
            <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Track assumption · ${assumption}`} onClick={() => onQuestion(assumption, item.id)}>Track assumption</Button>
          </li>)}</ul>
        </div>}
        <p className="text-sm text-ink-500">Saving this refinement creates a revised draft and requires a new sign-off.</p>
        <Button variant="secondary" disabled={disabled || unavailable} onClick={() => onRefine(item, result)}>Review as a new revision</Button>
      </>}
    </section>
  );
}
