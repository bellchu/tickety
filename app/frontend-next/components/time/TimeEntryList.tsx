import { Funnel } from "lucide-react";
import { Button, DataListCard, DataTable, DataTableViewport, ListText } from "@/components/ui";
import { formatLocalDateTime, parseApiDateTime } from "@/lib/date-time";
import { formatDuration } from "@/lib/time-entry";
import type { TimeEntry } from "@/lib/types";

function RecordedAt({ value }: { value: TimeEntry["entry_date"] }) {
  const date = parseApiDateTime(value);
  if (!date) return <>Date unavailable</>;

  return (
    <time dateTime={date.toISOString()} className="tabular-nums">
      {formatLocalDateTime(date, { dateStyle: "medium" })}{" "}
      <span className="whitespace-nowrap md:block">{formatLocalDateTime(date, { timeStyle: "short" })}</span>
    </time>
  );
}

interface TimeEntryListProps {
  entries: TimeEntry[];
  onFilter?: (ticketId: string) => void;
}

interface WorkItemProps {
  entry: TimeEntry;
  onFilter: TimeEntryListProps["onFilter"];
  showDuration?: boolean;
}

function WorkItem({ entry, onFilter, showDuration }: WorkItemProps) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <ListText text={entry.description} className="text-sm font-semibold leading-5 text-ink-700 md:font-medium" />
        {showDuration && <span className="shrink-0 text-sm font-semibold tabular-nums text-ink-700">{formatDuration(entry.minutes)}</span>}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 md:justify-start">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-500 [overflow-wrap:anywhere]">
          <span>Ticket <bdi className="font-mono font-semibold text-ink-600">{entry.ticket_id}</bdi></span>
          <span className="tabular-nums">Entry #{entry.id}</span>
        </div>
        {onFilter && entry.ticket_id && (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 gap-1.5 bg-linen-200 px-2 text-ink-600"
            aria-label={`Filter by ticket ${entry.ticket_id}`}
            leadingIcon={<Funnel className="h-3.5 w-3.5" />}
            onClick={() => onFilter(entry.ticket_id)}
          >Filter</Button>
        )}
      </div>
    </>
  );
}

export function TimeEntryList({ entries, onFilter }: TimeEntryListProps) {
  return (
    <>
      <div className="grid gap-3 bg-linen-100/60 p-3 md:hidden">
        {entries.map(entry => (
          <DataListCard key={entry.id}>
            <WorkItem entry={entry} onFilter={onFilter} showDuration />
            <div className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-linen-300 pt-3 text-xs text-ink-500">
              <ListText text={entry.user_name || entry.user_id} />
              <RecordedAt value={entry.entry_date} />
            </div>
          </DataListCard>
        ))}
      </div>
      <DataTableViewport label="Recorded time entries" className="hidden md:block">
        <DataTable className="min-w-[640px]">
          <colgroup>
            <col className="w-[42%]" />
            <col className="w-[22%]" />
            <col className="w-[16%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead className="bg-linen-100 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-400">
            <tr>
              <th scope="col" className="px-5 py-3">Work item</th>
              <th scope="col" className="px-4 py-3">Contributor</th>
              <th scope="col" className="px-4 py-3 text-right">Duration</th>
              <th scope="col" className="px-5 py-3">Recorded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linen-300">
            {entries.map(entry => (
              <tr key={entry.id} className="hover:bg-linen-100">
                <td className="px-5 py-4"><WorkItem entry={entry} onFilter={onFilter} /></td>
                <td className="px-4 py-4 text-xs text-ink-500"><ListText text={entry.user_name || entry.user_id} /></td>
                <td className="px-4 py-4 text-right font-semibold tabular-nums text-ink-700">{formatDuration(entry.minutes)}</td>
                <td className="px-5 py-4 text-xs leading-5 text-ink-500"><RecordedAt value={entry.entry_date} /></td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </DataTableViewport>
    </>
  );
}
