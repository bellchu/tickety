"use client";

import { controlScrollMargins, keepControlInView, priorities } from "./fields";
import { requirementChanges, requirementChangeSummary } from "@/lib/requirement-history";
import { requirementErrorMessage } from "@/lib/requirement-errors";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import { Button } from "@/components/ui";
import type { BusinessRequirement } from "@/lib/requirements-types";

const labels: Record<string, string> = { created: "Requirement captured", edited: "Requirement revised", signed_off: "Business sign-off", story_created: "Story prepared", blocked: "Reopened by a blocking question" };
function value(item: unknown, field: keyof BusinessRequirement, sourceNames: Map<string, string>): string {
  if (item === null || item === undefined || item === "") return "—";
  if (field === "source_id") return `${sourceNames.get(String(item)) || "Source unavailable"} (${String(item)})`;
  if (field === "priority") return (priorities as Record<string, string>)[String(item)] || String(item);
  if (field === "status") return item === "validated" ? "Signed off" : "Draft";
  if (field === "validated_at") return formatLocalDateTime(String(item));
  if (Array.isArray(item)) return item.join("\n");
  if (typeof item === "object" && "statement" in item) {
    const story = item as { statement: string; acceptance_criteria?: string[] };
    return [story.statement, ...(story.acceptance_criteria || []).map(criterion => `• ${criterion}`)].join("\n");
  }
  return String(item);
}

const pageSize = 10;

interface HistoryProps {
  workspaceId: string;
  request: { id: string };
  revision: number;
  sourceNames: Map<string, string>;
  onClose: () => void;
  onDecisions: () => void;
}

export function RequirementHistoryPanel({ workspaceId, request, revision, sourceNames, onClose, onDecisions }: HistoryProps) {
  const opened = useRef<HistoryProps["request"] | null>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const [page, setPage] = useState({ revision, offset: 0 });
  const offset = page.revision === revision ? page.offset : 0;
  const query = useQuery({
    queryKey: ["requirement-history", workspaceId, request.id, revision, offset],
    queryFn: () => api.getRequirementHistory(workspaceId, request.id, offset),
  });
  const data = query.data;
  const loading = query.isPending || query.isFetching;
  const failed = query.isError && !loading;
  const range = data?.items.length
    ? `Changes ${offset + 1}–${offset + data.items.length} of ${data.total}`
    : "No history has been recorded yet. Changes made before history tracking was introduced are not reconstructed.";

  function titleRef(title: HTMLHeadingElement | null) {
    if (!title || opened.current === request) return;
    opened.current = request;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  }

  function focusResult() {
    result.current?.focus({ preventScroll: true });
    result.current?.scrollIntoView({ block: "start" });
  }

  function setOffset(next: number) {
    focusResult();
    setPage({ revision, offset: next });
  }

  return <section
    className={`min-w-0 space-y-4 rounded-xl border border-linen-400 bg-white p-4 [overflow-wrap:anywhere] sm:p-5 ${controlScrollMargins}`}
    aria-label="Requirement history"
    onFocus={keepControlInView}
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 ref={titleRef} tabIndex={-1} className="scroll-mt-20 rounded-md font-semibold text-ink-700 lg:scroll-mt-5">Requirement history</h2>
      <Button variant="ghost" onClick={onClose}>Close history</Button>
    </div>
    <p className="text-xs text-ink-500">Historical evidence is read-only. To restore earlier wording, edit the current requirement and obtain a new sign-off.</p>
    <p className="text-xs text-ink-500">Revision shown in the workspace: {revision}</p>
    <p
      ref={result}
      role={failed ? "alert" : "status"}
      tabIndex={-1}
      className={`scroll-mt-20 rounded-md p-3 text-sm font-medium lg:scroll-mt-5 ${failed ? "bg-rust-400/10 text-rust-600" : "bg-linen-100 text-ink-600"}`}
    >
      {loading ? "Loading history…" : failed ? requirementErrorMessage(query.error) : range}
    </p>
    {failed && <Button variant="secondary" onClick={() => { focusResult(); void query.refetch(); }}>Retry history</Button>}
    {data?.items.map(event => <details key={event.id} className="rounded-lg border border-linen-400 p-4">
      <summary className="cursor-pointer rounded-sm text-sm font-semibold leading-5">{event.after.reference} · Revision {event.revision} · {labels[event.action] || event.action}<span className="mt-1 block text-xs font-normal text-ink-500">{formatLocalDateTime(event.created_at)} · {event.actor_id || "Former member"}</span><span className="mt-1 block text-xs font-normal leading-5 text-ink-500">{requirementChangeSummary(event.before, event.after, event.action)}</span></summary>
      {event.action === "blocked" && <p className="mt-3 text-xs text-ink-500"><a href="#business-decisions" onClick={onDecisions} className="font-medium text-clay-700 underline underline-offset-2">Review related questions and decisions</a> for this requirement and the whole initiative. Their current status may differ from this historical event.</p>}
      <div className="mt-3 space-y-4">{requirementChanges(event.before, event.after).map(([key, label]) => <div key={key}>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</h3>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">{event.before && <div className="min-w-0 rounded bg-linen-100 p-3"><p className="text-[10px] text-ink-400">Before</p><pre className="whitespace-pre-wrap break-words font-sans text-xs leading-5">{value(event.before[key], key, sourceNames)}</pre></div>}<div className="min-w-0 rounded bg-moss-500/5 p-3"><p className="text-[10px] text-ink-400">After</p><pre className="whitespace-pre-wrap break-words font-sans text-xs leading-5">{value(event.after[key], key, sourceNames)}</pre></div></div>
      </div>)}</div>
    </details>)}
    {(offset > 0 || (data && data.total > pageSize)) && <nav
      aria-label="History pages"
      className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
    >
      {offset > 0 && <Button size="sm" variant="ghost" onClick={() => setOffset(0)}>Latest changes</Button>}
      <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Newer changes</Button>
      <Button variant="secondary" disabled={!data || offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>Older changes</Button>
    </nav>}
  </section>;
}
