"use client";

import { useRef, useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import type { RequirementSource } from "@/lib/requirements-types";
import { kinds } from "./fields";

interface EvidenceListProps {
  workspaceId: string;
  sources: RequirementSource[];
  counts: ReadonlyMap<string, number>;
  openId: string;
  pending: string;
  onPendingChange: (saving: boolean) => void;
  refreshing: boolean;
  refreshFailed: boolean;
  onRefresh: () => Promise<unknown>;
  onToggle: (id: string) => void;
  onShowLinked: (id: string) => void;
  onLink: (id: string) => void;
  onExplore?: (id: string, trigger: HTMLButtonElement) => void;
  children: ReactNode;
}

type Review = { id: string; index: number; title: string; background: boolean } & (
  | { state: "saving" | "saved" }
  | { state: "error"; message: string }
);

export function EvidenceList({
  workspaceId, sources, counts, openId, pending, onPendingChange, refreshing, refreshFailed, onRefresh,
  onToggle, onShowLinked, onLink, onExplore, children,
}: EvidenceListProps) {
  const [review, setReview] = useState<Review | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const focusRequested = useRef(false);
  const saving = pending === "context";
  const needsRefresh = review?.state === "saved" && (refreshFailed || interrupted);

  function reviewRef(node: HTMLDivElement | null) {
    panel.current = node;
    if (!node) return;
    if (focusRequested.current) {
      focusRequested.current = false;
      node.focus({ preventScroll: true });
    }
    if (node.ownerDocument.activeElement === node) node.scrollIntoView({ block: "center" });
  }

  async function refresh() {
    setInterrupted(false);
    try {
      await onRefresh();
    } catch {
      setInterrupted(true);
    }
  }

  async function changeReview(source: RequirementSource, index: number) {
    if (pending || needsRefresh) return;
    const change = { id: source.id, title: source.title, index, background: !source.context_reviewed_at };
    focusRequested.current = true;
    onPendingChange(true);
    setReview({ ...change, state: "saving" });
    try {
      await api.reviewRequirementSourceContext(workspaceId, source.id, change.background);
      setReview({ ...change, state: "saved" });
      await refresh();
    } catch (error) {
      setReview({ ...change, state: "error", message: requirementErrorMessage(error) });
      if (error instanceof APIError && error.status === 409) await refresh();
    } finally {
      onPendingChange(false);
    }
  }

  const cards = sources.map((item, index) => {
    const linked = counts.get(item.id) ?? 0;
    const expanded = item.id === openId;
    const action = item.context_reviewed_at ? "Revisit source" : "Keep as background";
    const exploring = pending === `gather-${item.id}`;
    return <article key={item.id} aria-labelledby={`source-title-${item.id}`} className="space-y-3 rounded-xl border border-linen-400 bg-white p-4 [overflow-wrap:anywhere]">
      <h3>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`source-content-${item.id}`}
          className="w-full rounded-md text-left focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          onClick={() => onToggle(item.id)}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wide text-clay-700">{kinds[item.kind]}</span>
          <span id={`source-title-${item.id}`} className="mt-1 block text-sm font-semibold text-ink-700">{item.title}</span>
          <span className="mt-1 block text-xs text-ink-500">{linked} linked {linked === 1 ? "requirement" : "requirements"}</span>
          <span className="mt-2 inline-block text-xs font-medium text-clay-700 underline underline-offset-2">{expanded ? "Hide source text" : "Read source text"}</span>
        </button>
      </h3>
      {item.context_reviewed_at && <p className="text-xs text-moss-700">Kept as background · {formatLocalDateTime(item.context_reviewed_at)} · {item.context_reviewed_by || "Former member"}</p>}
      {(!linked || item.context_reviewed_at) && <div className="space-y-1">
        <Button size="sm" variant="ghost" aria-label={`${action} · ${item.title}`} disabled={Boolean(pending) || needsRefresh} onClick={() => changeReview(item, index)}>{action}</Button>
        <p className="text-xs text-ink-500">Background material stays available for future exploration and evidence.</p>
      </div>}
      {linked > 0 && <a
        href="#requirement-list"
        aria-label={`View linked requirements · ${item.title}`}
        className="inline-flex min-h-11 items-center rounded-md text-xs font-medium text-clay-700 underline underline-offset-2 sm:min-h-8"
        onClick={() => onShowLinked(item.id)}
      >View linked requirements</a>}
      <div id={`source-content-${item.id}`} hidden={!expanded}>
        {expanded && children}
      </div>
      <div className="flex flex-wrap gap-1 border-t border-linen-300 pt-3">
        <Button size="sm" variant="ghost" aria-label={`Link a requirement · ${item.title}`} disabled={Boolean(pending)} onClick={() => onLink(item.id)}>Link a requirement</Button>
        {onExplore && <Button
          size="sm"
          variant="secondary"
          aria-label={`${exploring ? "Exploring" : "Explore with AI"} · ${item.title}`}
          leadingIcon={<Sparkles size={13} />}
          pending={exploring}
          pendingLabel="Exploring"
          disabled={Boolean(pending)}
          onClick={event => onExplore(item.id, event.currentTarget)}
        >Explore with AI</Button>}
      </div>
    </article>;
  });

  if (review) {
    const current = sources.findIndex(item => item.id === review.id);
    cards.splice(current < 0 ? review.index : current, 0, <div
      key="review-feedback"
      ref={reviewRef}
      tabIndex={-1}
      role={review.state === "error" ? "alert" : "status"}
      aria-atomic="true"
      className={`scroll-mt-20 space-y-1 rounded-lg border p-3 text-sm [overflow-wrap:anywhere] lg:scroll-mt-5 ${
        review.state === "error" ? "border-rust-400/30 bg-rust-400/10 text-rust-600"
          : "border-moss-500/30 bg-moss-500/10 text-ink-700"
      }`}
    >
      <p className="line-clamp-2 font-medium">{review.title}</p>
      {review.state === "saving" && <p>Updating source…</p>}
      {review.state === "error" && <p>{review.message}</p>}
      {review.state === "saved" && <>
        <p>{review.background ? "Kept as background." : "Removed from background."}</p>
        {saving || refreshing ? <p>Refreshing evidence…</p> : needsRefresh ? <>
          <p>Saved. Refresh to see the latest evidence.</p>
          <Button size="sm" variant="secondary" disabled={Boolean(pending)} onClick={() => {
            panel.current?.focus({ preventScroll: true });
            void refresh();
          }}>Refresh evidence</Button>
        </> : current < 0 && <p>This source is outside the current filters.</p>}
      </>}
    </div>);
  }
  return <>{cards}</>;
}
