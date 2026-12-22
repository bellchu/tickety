import type { Settings, TicketPriorityConfig } from "./types";
import type { SettingsDraft } from "./settings-draft";

export const slaTargets = [
  { key: "SLA_P1_HOURS", priority: "P1", label: "P1 (Critical)", hours: "4" },
  { key: "SLA_P2_HOURS", priority: "P2", label: "P2 (High)", hours: "24" },
  { key: "SLA_P3_HOURS", priority: "P3", label: "P3 (Normal)", hours: "72" },
  { key: "SLA_P4_HOURS", priority: "P4", label: "P4 (Low)", hours: "168" },
] as const;

export type SlaKey = (typeof slaTargets)[number]["key"];

export function priorityOverride(
  priority: (typeof slaTargets)[number]["priority"],
  choices: readonly Pick<TicketPriorityConfig, "name" | "sla_hours">[] | undefined,
) {
  const target = choices?.find(({ name }) => name.replace(/^ +| +$/g, "").toUpperCase() === priority);
  return target?.sla_hours || undefined;
}

export function slaDefaults(settings?: Partial<Settings>) {
  return Object.fromEntries(slaTargets.map(({ key, hours }) => [key, settings?.[key] || hours]));
}

export function slaErrors(baseline: Partial<Settings>, draft: SettingsDraft) {
  const errors: Partial<Record<SlaKey, string>> = {};
  for (const { key } of slaTargets) {
    const edit = draft[key];
    if (edit === undefined || edit === baseline[key]) continue;
    if (!/^[0-9]{1,3}$/.test(edit) || Number(edit) < 1 || Number(edit) > 720) {
      errors[key] = "Enter 1–720 whole hours.";
    }
  }
  return errors;
}
