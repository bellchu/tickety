import { parseApiDateTime, toLocalDateTimeInput } from "./date-time";
import type { ChangeRecord } from "./types";

type Schedule = Pick<ChangeRecord, "scheduled_start" | "scheduled_end">;
export type ChangeTimeInput = { local: string; occurrence?: string };

function possibleInstants(local: string) {
  const first = new Date(local);
  if (toLocalDateTimeInput(first) !== local) return [];
  const tomorrow = new Date(first);
  tomorrow.setDate(first.getDate() + 1);
  const shift = tomorrow.getTimezoneOffset() - first.getTimezoneOffset();
  if (shift <= 0) return [first];
  const second = new Date(first.getTime() + shift * 60_000);
  return toLocalDateTimeInput(second) === local ? [first, second] : [first];
}

function resolveTime(original: string | null | undefined, input?: ChangeTimeInput) {
  const saved = parseApiDateTime(original);
  const local = input?.local ?? toLocalDateTimeInput(saved);
  const options = local ? possibleInstants(local) : [];
  const savedMinute = options.find((date) =>
    saved && Math.floor(date.getTime() / 60_000) === Math.floor(saved.getTime() / 60_000)
  );
  const selected = input?.occurrence
    ? options.find((date) => date.toISOString() === input.occurrence)
    : savedMinute ?? (options.length === 1 ? options[0] : undefined);
  const instant = selected && selected === savedMinute ? saved : selected ?? null;
  const error = local && !options.length
    ? "This local time doesn’t exist. Choose another time."
    : local && !instant
      ? "This time occurs twice. Choose the first or second occurrence."
      : null;
  return { local, options, occurrence: selected?.toISOString() ?? "", instant, changed: saved?.getTime() !== instant?.getTime(), error };
}

export function changeSchedule(original: Schedule | null, startInput?: ChangeTimeInput, endInput?: ChangeTimeInput) {
  const start = resolveTime(original?.scheduled_start, startInput);
  const end = resolveTime(original?.scheduled_end, endInput);
  if (start.instant && end.instant && end.instant <= start.instant) {
    end.error = "The end time must be later than the start time.";
  }
  const fields: Partial<Schedule> = {};
  if (start.changed) fields.scheduled_start = start.instant?.toISOString() ?? null;
  if (end.changed) fields.scheduled_end = end.instant?.toISOString() ?? null;
  return { start, end, fields: start.error || end.error ? null : fields };
}

export type ChangeTime = ReturnType<typeof resolveTime>;
