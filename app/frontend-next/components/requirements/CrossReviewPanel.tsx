"use client";

import { useId, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { filterRequirements, requirementSnapshotsCurrent } from "@/lib/requirement-workspace";
import { reviewQuestionDraft } from "@/lib/requirement-review-question";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import type { BusinessRequirement, RequirementCrossReview } from "@/lib/requirements-types";
import { Button } from "@/components/ui";
import { Field, controlScrollMargins, inputStyle, keepControlInView } from "./fields";

interface CrossReviewProps {
  workspaceId: string;
  items: BusinessRequirement[];
  onQuestion: (question: string, requirementId: string | null) => void;
}

type Selection = Pick<BusinessRequirement, "id" | "reference">;
type Review =
  | { state: "pending" }
  | { state: "failed"; message: string }
  | { state: "ready"; result: RequirementCrossReview };

const limit = 8;
const headingStyle = "scroll-mt-24 rounded-md text-sm font-semibold text-ink-700 lg:scroll-mt-8";

function focusTarget(node: HTMLElement) {
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: "start" });
}

export function CrossReviewPanel({ workspaceId, items, onQuestion }: CrossReviewProps) {
  const contentId = useId();
  const destination = useRef<string | null>(null);
  const selectionTitle = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Selection[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const matching = useMemo(() => open ? filterRequirements(items, search, "all") : [], [open, items, search]);
  const byId = useMemo(() => new Map(open ? items.map(item => [item.id, item]) : []), [open, items]);
  const ids = selected.map(item => item.id);
  const missing = ids.some(id => !byId.has(id));
  const pending = review?.state === "pending";
  const canReview = open && !pending && !missing && ids.length >= 2 && ids.length <= limit;
  const result = review?.state === "ready" ? review.result : null;
  const stale = result && !requirementSnapshotsCurrent(result.requirements, items);
  const changed = result && (result.requirements.length !== ids.length || result.requirements.some(item => !ids.includes(item.id)));

  function focusRef(node: HTMLElement | null, key: string) {
    if (!node || destination.current !== key) return;
    destination.current = null;
    focusTarget(node);
  }

  function toggle(item: Selection, checked: boolean) {
    if (pending || checked === ids.includes(item.id) || (checked && ids.length >= limit)) return;
    const { id, reference } = item;
    setSelected(checked ? [...selected, { id, reference }] : selected.filter(entry => entry.id !== id));
  }

  function remove(item: Selection, index: number) {
    const next = selected[index + 1] ?? selected[index - 1];
    destination.current = next ? `remove-${next.id}` : "search";
    toggle(item, false);
  }

  async function analyze() {
    if (!canReview) return;
    destination.current = "review";
    setReview({ state: "pending" });
    try {
      const response = await api.crossReviewRequirements(workspaceId, ids);
      setReview({ state: "ready", result: response });
    } catch (error) {
      setReview({ state: "failed", message: requirementErrorMessage(error) });
    }
  }

  function track(finding: RequirementCrossReview["findings"][number]) {
    if (!result || stale || changed) return;
    const scope = finding.references.flatMap(reference => result.requirements.filter(item => item.reference === reference));
    onQuestion(reviewQuestionDraft(finding.question, finding.finding, scope), scope.length === 1 ? scope[0].id : null);
  }

  return (
    <section
      aria-label="Cross-requirement review"
      className={`min-w-0 space-y-4 rounded-xl border border-linen-400 bg-white p-4 [overflow-wrap:anywhere] ${controlScrollMargins}`}
      onFocus={keepControlInView}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Check how the requirements fit together</h3>
          <p className="mt-1 text-sm text-ink-500">Explore possible conflicts, overlaps and dependencies.</p>
        </div>
        <Button size="sm" variant="secondary" aria-expanded={open} aria-controls={open ? contentId : undefined} onClick={() => {
          destination.current = open ? null : "search";
          setOpen(!open);
        }}>{open ? "Close cross-check" : "Cross-check scope"}</Button>
      </div>
      {open && <div id={contentId} className="space-y-3">
        <p className="text-sm text-ink-500">Choose 2–8 requirements. AI suggestions do not change scope or sign-off.</p>
        <Field label="Find requirements for cross-check">
          <input
            ref={node => focusRef(node, "search")}
            type="search"
            className={`${inputStyle} min-h-11 font-normal`}
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search by reference or text"
          />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-atomic="true" className="text-sm text-ink-600">
            <strong className="tabular-nums">{ids.length} / {limit} selected</strong> · {matching.length} {matching.length === 1 ? "match" : "matches"}
            {ids.length === limit && " · Remove one to select another."}
          </p>
          {selected.length > 0 && <Button size="sm" variant="ghost" onClick={() => {
            if (selectionTitle.current) focusTarget(selectionTitle.current);
          }}>View selection</Button>}
        </div>
        {matching.length === 0 ? <div className="space-y-2 rounded-lg bg-linen-100 p-3 text-sm">
          <p>No matching requirements. Your selection is kept.</p>
          <Button size="sm" variant="secondary" onClick={() => {
            destination.current = "search";
            setSearch("");
          }}>Clear search</Button>
        </div> : <fieldset className="min-w-0">
          <legend className="sr-only">Matching requirements</legend>
          <div className="max-h-56 divide-y divide-linen-300 overflow-y-auto rounded-lg border border-linen-400">
            {matching.map(item => {
              const checked = ids.includes(item.id);
              const disabled = pending || (!checked && ids.length >= limit);
              return <label key={item.id} className={`flex min-h-11 items-start gap-2 px-3 py-2.5 text-sm focus-within:ring-2 focus-within:ring-inset focus-within:ring-clay-600 ${checked ? "bg-linen-100" : ""} ${disabled ? "cursor-default text-ink-500" : "cursor-pointer hover:bg-linen-100"}`}>
                <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={checked} disabled={disabled}
                  onChange={event => toggle(item, event.target.checked)} />
                <span className="min-w-0">{item.reference} · {item.title}{item.priority === "wont" ? " · Not this time" : ""}</span>
              </label>;
            })}
          </div>
        </fieldset>}
        {selected.length > 0 && <div className="space-y-2">
          <h4 ref={selectionTitle} tabIndex={-1} className={headingStyle}>Selected requirements</h4>
          <ul className="space-y-1">
            {selected.map((entry, index) => {
              const item = byId.get(entry.id);
              return <li key={entry.id} className="flex items-start justify-between gap-2 rounded-lg bg-linen-100 px-3 py-2 text-sm">
                <span className="min-w-0 py-1.5">
                  {entry.reference} · {item ? item.title : "No longer available"}{item?.priority === "wont" ? " · Not this time" : ""}
                </span>
                <Button
                  ref={node => focusRef(node, `remove-${entry.id}`)}
                  size="sm" variant="ghost" className="shrink-0" disabled={pending}
                  aria-label={`Remove ${entry.reference} from cross-check`}
                  onClick={() => remove(entry, index)}
                >Remove</Button>
              </li>;
            })}
          </ul>
          {missing && <p role="status" className="text-sm text-amber-800">Remove unavailable requirements before running the cross-check.</p>}
        </div>}
        <Button size="sm" pending={pending} disabled={!canReview} onClick={analyze}>Review selected requirements</Button>
        {review && <div className="space-y-3 border-t border-linen-400 pt-3">
          <h4 ref={node => focusRef(node, "review")} tabIndex={-1} className={headingStyle}>Cross-check results</h4>
          <p role="status" aria-atomic="true" className="text-sm text-ink-600">
            {pending ? "Reviewing selected requirements…" : result
              ? `${result.findings.length} ${result.findings.length === 1 ? "finding" : "findings"} · ${result.requirements.map(item => `${item.reference} r${item.revision}`).join(", ")}`
              : "Couldn’t complete the cross-check"}
          </p>
          {review.state === "failed" && <p role="alert" className="text-sm text-rust-600">{review.message}</p>}
          {result && <>
            <p className="text-sm text-ink-500">{result.model}</p>
            {result.input_truncated && <p className="text-sm text-amber-800">Some requirement details did not fit in the analysis. Check the complete requirements before deciding.</p>}
            {(stale || changed) && <p role="status" className="text-sm text-amber-800">
              {stale ? "A reviewed requirement has changed." : "These findings cover a different selection."} Run a new cross-check before tracking these findings.
            </p>}
            {result.findings.length === 0 && <p className="text-sm text-ink-500">No findings were suggested. This does not establish that the requirements are complete or consistent.</p>}
            {result.findings.map((finding, index) => <article key={index} className="space-y-2 rounded-lg bg-linen-100 p-3 text-sm">
              <h5 className="font-semibold capitalize text-clay-700">{finding.category.replaceAll("_", " ")} · {finding.references.join(", ")}</h5>
              <p>{finding.finding}</p>
              <p className="text-ink-600">{finding.question}</p>
              <Button size="sm" variant="secondary" disabled={Boolean(stale || changed)} aria-label={`Track review question · ${finding.question}`}
                onClick={() => track(finding)}>Track review question</Button>
            </article>)}
          </>}
        </div>}
      </div>}
    </section>
  );
}
