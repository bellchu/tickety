"use client";

import { useId, useRef, type RefObject } from "react";
import { Button } from "@/components/ui";
import type { RequirementFilter, RequirementOrder } from "@/lib/requirement-workspace";
import { controlScrollMargins, inputStyle, keepControlInView } from "./fields";

interface FilterValues {
  search: string;
  filter: RequirementFilter;
  sourceFilter: string;
}

export const allRequirements: FilterValues = { search: "", filter: "all", sourceFilter: "" };

interface RequirementFiltersProps {
  value: FilterValues;
  onChange: (value: FilterValues) => void;
  order: RequirementOrder;
  onOrder: (value: RequirementOrder) => void;
  sourceNames: ReadonlyMap<string, string>;
  searchRef: RefObject<HTMLInputElement | null>;
  count: number;
  total: number;
}

export function focusFilter(target: HTMLInputElement | HTMLSelectElement | null) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "center" });
}

export function RequirementFilters({ value, onChange, order, onOrder, sourceNames, searchRef, count, total }: RequirementFiltersProps) {
  const source = useRef<HTMLSelectElement>(null);
  const help = useId();
  const { search, filter, sourceFilter } = value;
  const selected = sourceFilter && (sourceNames.get(sourceFilter) || "the selected source");
  const labelStyle = "min-w-0 text-xs font-medium text-ink-600";
  const controlStyle = `${inputStyle} min-h-11 font-normal`;
  return (
    <div className={`space-y-3 rounded-xl border border-linen-400 bg-white p-4 ${controlScrollMargins}`} onFocus={keepControlInView}>
      <div>
        <label className={labelStyle}>
          Search requirements
          <input
            ref={searchRef}
            className={controlStyle}
            type="search"
            placeholder="Search saved work"
            aria-describedby={help}
            value={search}
            onChange={event => onChange({ ...value, search: event.target.value })}
          />
        </label>
        <p id={help} className="mt-1 text-xs text-ink-500">Includes evidence, acceptance criteria and user stories.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className={labelStyle}>
          Show requirements
          <select className={controlStyle} value={filter} onChange={event => onChange({ ...value, filter: event.target.value as RequirementFilter })}>
            <option value="all">All work</option>
            <option value="questions">Open questions</option>
            <option value="review">Ready for review</option>
            <option value="agreed">Agreed · needs a story</option>
            <option value="delivery">Delivery ready</option>
            <option value="deferred">Not this time</option>
          </select>
        </label>
        <label className={labelStyle}>
          Filter requirements by source
          <select ref={source} className={controlStyle} value={sourceFilter} onChange={event => onChange({ ...value, sourceFilter: event.target.value })}>
            <option value="">All sources</option>
            {Array.from(sourceNames, ([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
        <label className={labelStyle}>
          Order requirements
          <select className={controlStyle} value={order} onChange={event => onOrder(event.target.value as RequirementOrder)}>
            <option value="recorded">Recorded order</option>
            <option value="priority">Business priority</option>
          </select>
        </label>
      </div>
      {filter === "agreed" && <p className="text-xs text-ink-500">These requirements are signed off and have no blocking business questions. Prepare their user stories for delivery-team review.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linen-300 pt-3">
        <p role="status" aria-atomic="true" className="text-sm text-ink-600 [overflow-wrap:anywhere]">
          <strong className="font-semibold tabular-nums">{count} of {total}</strong> {total === 1 ? "requirement" : "requirements"}{selected && ` · ${selected}`}
        </p>
        {selected && <Button size="sm" variant="secondary" onClick={() => {
          onChange({ ...value, sourceFilter: "" });
          focusFilter(source.current);
        }}>Show all sources</Button>}
      </div>
    </div>
  );
}
