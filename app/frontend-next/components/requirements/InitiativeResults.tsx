"use client";

import { useRef } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, FileText } from "lucide-react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date-time";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { RequirementInput } from "./BoundedText";
import { panelStyle } from "./fields";

type Filters = { input: string; search: string; offset: number };

interface InitiativeResultsProps {
  filters: Filters;
  onChange: (filters: Filters) => void;
  initiativeURL: (id: string) => string;
}

export function InitiativeResults({ filters, onChange, initiativeURL }: InitiativeResultsProps) {
  const queryClient = useQueryClient();
  const label = useRef<HTMLLabelElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const { input, offset, search } = filters;
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["requirement-workspaces", offset, search],
    queryFn: () => api.getRequirementWorkspaces(offset, search),
  });
  const missingPage = data && !data.items.length && data.total > 0;

  function resultMessage() {
    if (error) return data
      ? "Couldn’t update progress. Showing previously loaded initiatives."
      : requirementErrorMessage(error);
    if (!data) return "Loading initiatives…";
    if (missingPage) return "This page is no longer available.";
    if (isFetching) return "Updating initiative progress…";
    if (data.total === 0) return "0 initiatives";
    if (data.total === 1) return "1 initiative";
    return `${offset + 1}–${offset + data.items.length} of ${data.total} initiatives`;
  }

  function focusResults() {
    status.current?.focus({ preventScroll: true });
    status.current?.scrollIntoView({ block: "start" });
  }

  function changePage(next: number) {
    focusResults();
    onChange({ ...filters, offset: next });
  }

  function recoverFirstPage() {
    void queryClient.invalidateQueries({ queryKey: ["requirement-workspaces", 0, search], exact: true });
    changePage(0);
  }

  function clearSearch() {
    const field = label.current?.control;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
    onChange({ input: "", search: "", offset: 0 });
  }

  return <div className="space-y-4">
    <form
      role="search"
      aria-label="Initiatives"
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={event => {
        event.preventDefault();
        focusResults();
        onChange({ input, search: input.trim(), offset: 0 });
      }}
    >
      <label ref={label} className="min-w-0 flex-1 text-sm font-medium text-ink-600">
        Find initiatives by name or objective
        <RequirementInput
          type="search"
          maxLength={200}
          className="input-base mt-1 min-h-11 scroll-mt-20 font-normal [&::-webkit-search-cancel-button]:hidden"
          value={input}
          onChange={event => onChange({ ...filters, input: event.target.value })}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11 flex-auto" type="submit" variant="secondary">Search initiatives</Button>
        {(input || search) && <Button className="min-h-11" variant="ghost" onClick={clearSearch}>Clear search</Button>}
      </div>
    </form>
    <p ref={status} role="status" aria-atomic={true} tabIndex={-1}
      className={`scroll-mt-20 rounded-md text-sm font-medium tabular-nums lg:scroll-mt-5 ${error ? "border border-rust-400/30 bg-rust-400/10 p-3 text-rust-600" : "text-ink-500"}`}>
      {resultMessage()}
    </p>
    {error && <Button variant="secondary" pending={isFetching} pendingLabel="Loading initiatives…" onClick={() => {
      focusResults();
      void refetch();
    }}>Retry loading initiatives</Button>}
    {missingPage && <Button variant="secondary" onClick={recoverFirstPage}>First page</Button>}
    {data?.total === 0 && <div className={`${panelStyle} text-center`}>
      <FileText aria-hidden="true" className="mx-auto mb-3 text-ink-400" />
      <h2 className="font-semibold">{search ? "No initiatives match this search" : "Start with a business question"}</h2>
      <p className="mt-2 text-sm text-ink-500">{search ? "Try another name or business objective, or clear the search." : "Create your first initiative, then add the material that explains the problem."}</p>
    </div>}
    {data && data.items.length > 0 && <div className="grid gap-4 md:grid-cols-2">{data.items.map(workspace => {
      const summary = data.summaries?.[workspace.id];
      return <Link key={workspace.id} href={initiativeURL(workspace.id)} prefetch={false}
        className={`${panelStyle} scroll-mt-20 text-left transition hover:border-clay-400 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]`}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink-700">{workspace.title}</h2>
          <ArrowUpRight aria-hidden="true" className="mt-1 shrink-0 text-clay-700" size={18} />
        </div>
        <p className="mt-2 line-clamp-3 text-sm text-ink-500">{workspace.objective}</p>
        {data.summaries && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
          {Boolean(summary?.blocking_questions) && <span className="font-semibold text-amber-800">Blocking questions: {summary?.blocking_questions}</span>}
          <span>Requirements: {summary?.requirements || 0}</span>
          <span>Awaiting agreement: {summary?.drafts || 0}</span>
          {summary?.agreed !== undefined && <span>Agreed, needs a story: {summary.agreed}</span>}
          <span>Stories prepared: {summary?.stories || 0}</span>
          {summary?.deferred !== undefined && <span>Deferred: {summary.deferred}</span>}
        </div>}
        <p className="mt-4 text-xs text-ink-400">Created {formatLocalDateTime(workspace.created_at)}</p>
      </Link>;
    })}</div>}
    {data && !missingPage && data.total > data.limit && <nav aria-label="Initiative pages" className="flex flex-wrap items-center justify-between gap-2">
      <Button className="min-h-11" variant="secondary" disabled={offset === 0} onClick={() => changePage(Math.max(0, offset - data.limit))}>Previous</Button>
      <span className="text-xs font-medium tabular-nums text-ink-500">Page {Math.floor(offset / data.limit) + 1} of {Math.ceil(data.total / data.limit)}</span>
      <Button className="min-h-11" variant="secondary" disabled={offset + data.limit >= data.total} onClick={() => changePage(offset + data.limit)}>Next</Button>
    </nav>}
  </div>;
}
