"use client";

import type { ReactNode, RefCallback } from "react";
import { StoryCopy } from "./StoryCopy";
import { priorities } from "./fields";
import { CheckCircle2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import { formatLocalDateTime } from "@/lib/date-time";
import type { BusinessRequirement } from "@/lib/requirements-types";

export function RequirementCard({
  item, titleRef, sourceTitle, canAI, canDeliver, busy, pending, blocked,
  onDecisions, onEvidence, onEdit, onReview, onHistory, onSignOff, onCreateStory, creatingStory, storyResult, storyRef, storyText, snapshot, onCopyPending, onRefine,
}: {
  item: BusinessRequirement;
  titleRef?: RefCallback<HTMLHeadingElement>;
  blocked: boolean;
  sourceTitle: string;
  canAI: boolean;
  canDeliver: boolean;
  busy: boolean;
  pending: string;
  onDecisions: () => void;
  onEvidence: () => void;
  onEdit: () => void;
  onHistory: (trigger: HTMLButtonElement) => void;
  onReview: (trigger: HTMLButtonElement) => void;
  onSignOff: () => void;
  onCreateStory: (trigger: HTMLButtonElement) => void;
  creatingStory: boolean;
  storyResult?: ReactNode;
  storyRef?: RefCallback<HTMLElement>;
  storyText: () => string;
  snapshot: number;
  onCopyPending: (pending: boolean) => void;
  onRefine: (trigger: HTMLButtonElement) => void;
}) {
  const deferred = item.priority === "wont";
  const needsClarity = blocked || item.quality_issues.length > 0;
  const status = deferred ? "Not this time" : item.story ? "Delivery ready" : item.status === "validated" ? "Agreed" : needsClarity ? "Needs clarity" : "Ready for review";
  return (
    <article className="overflow-hidden rounded-xl border border-linen-400 bg-white shadow-sm">
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span id={`requirement-reference-${item.id}`} className="font-mono text-ink-400">{item.reference}</span>
          <span className={`rounded-full px-2.5 py-1 font-medium ${item.status === "validated" ? "bg-moss-500/10 text-moss-700" : needsClarity ? "bg-amber-50 text-amber-800" : "bg-linen-200 text-ink-500"}`}>{status}</span>
        </div>
        <h3
          id={`requirement-${item.id}`}
          aria-describedby={`requirement-reference-${item.id}`}
          ref={titleRef}
          tabIndex={-1}
          className="scroll-mt-28 break-words rounded-md text-lg font-semibold leading-6 text-ink-700 lg:scroll-mt-16"
        >{item.title}</h3>
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-500">{item.action || "The required capability still needs to be clarified."}</p>
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink-600"><strong className="font-medium">Business outcome:</strong> {item.benefit || "The expected business outcome still needs to be agreed."}</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-400">
          <span className="min-w-0 [overflow-wrap:anywhere]">{item.actor || "Stakeholder to confirm"}</span>
          <span>{priorities[item.priority]}</span>
          <span className="min-w-0 [overflow-wrap:anywhere]">{sourceTitle}</span>
        </div>
        {deferred && <p className="text-sm text-ink-500">Preserved for future consideration. Change the priority to bring this requirement back into delivery scope.</p>}
        {!deferred && needsClarity && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-medium">Questions to resolve</p>{blocked && <p className="mt-1">Resolve the linked blocking questions in the decision log before {item.status === "validated" ? "creating a story" : "sign-off"}.</p>}
          <ul className="mt-1 list-disc space-y-1 pl-5">{item.quality_issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
        </div>}
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-ink-600">Evidence & acceptance criteria ({item.acceptance_criteria.length})</summary>
          <div className="mt-3 space-y-3 text-ink-500">
            <blockquote className="whitespace-pre-wrap break-words border-l-2 border-clay-300 pl-3 italic">“{item.evidence_quote}”</blockquote>
            <Button size="sm" variant="ghost" onClick={onEvidence}>Read in original source</Button>
            <ul className="list-disc space-y-1 pl-5">{item.acceptance_criteria.map((criterion, index) => <li key={index} className="whitespace-pre-wrap break-words">{criterion}</li>)}</ul>
            {item.validated_at && <p className="whitespace-pre-wrap break-words text-xs text-moss-700">Signed off as {item.reviewer_role} · {formatLocalDateTime(item.validated_at)}<br />{item.validation_note}</p>}
          </div>
        </details>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={onEdit}>Edit</Button>
          <Button size="sm" variant="ghost" onClick={event => onHistory(event.currentTarget)}>History</Button>
          <a href="#business-decisions" onClick={onDecisions} className="inline-flex items-center px-3 text-sm font-medium text-clay-700 underline underline-offset-2">Related decisions</a>
          {canAI && <Button size="sm" variant="ghost" leadingIcon={<Sparkles size={14} />} pending={pending === `review-${item.id}`} disabled={busy} aria-label={`Get AI perspective · ${item.reference}`} onClick={event => onReview(event.currentTarget)}>Get AI perspective</Button>}
          {!deferred && (item.status === "draft" ? (
            <Button size="sm" leadingIcon={<CheckCircle2 size={14} />} disabled={busy || needsClarity} onClick={onSignOff}>Sign off</Button>
          ) : !item.story && (
            <Button
              size="sm"
              aria-label={`${creatingStory ? "Creating user story" : "Create user story"} · ${item.reference}`}
              aria-busy={creatingStory}
              aria-disabled={!canDeliver || blocked || creatingStory}
              disabled={!creatingStory && (!canDeliver || blocked)}
              onClick={canDeliver && !blocked && !creatingStory ? event => onCreateStory(event.currentTarget) : undefined}
            >{creatingStory ? "Creating user story…" : "Create user story"}</Button>
          ))}
        </div>
        {storyResult}
      </div>
      {!deferred && item.story && <details className="border-t border-linen-400 bg-linen-50 px-5 py-4" open>
        <summary ref={storyRef} className="scroll-mt-20 cursor-pointer rounded-sm text-sm font-semibold text-ink-700 lg:scroll-mt-5">{item.story.reference} · User story</summary>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink-600">{item.story.statement}</p>
        <p className="mt-2 text-xs text-ink-500">Based on {item.story.requirement_reference} · Signed-off revision {item.story.validated_revision}</p>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-ink-700">Acceptance criteria for delivery ({item.story.acceptance_criteria.length})</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-600">{item.story.acceptance_criteria.map((criterion, index) => <li key={index} className="whitespace-pre-wrap break-words">{criterion}</li>)}</ul>
        </details>
        <StoryCopy
          reference={item.story.reference}
          snapshot={snapshot}
          enabled={!busy && canDeliver}
          getText={storyText}
          onPendingChange={onCopyPending}
        >
          {canAI && <Button size="sm" variant="ghost" leadingIcon={<Sparkles size={14} />} pending={pending === `refine-${item.id}`} disabled={busy} aria-label={`Explore another wording · ${item.reference}`} onClick={event => onRefine(event.currentTarget)}>Explore another wording</Button>}
        </StoryCopy>
      </details>}
    </article>
  );
}
