import type { Settings } from "./types";
import type { SettingsDraft } from "./settings-draft";

export const emailLimits = [
  { key: "EMAIL_SENDS_PER_MINUTE", label: "Sends per user / minute", limit: 60, fallback: "5" },
  { key: "EMAIL_RECIPIENTS_PER_DAY", label: "Recipients per user / day", limit: 10000, fallback: "500" },
] as const;

export type EmailLimitKey = (typeof emailLimits)[number]["key"];

export function emailDefaults(settings?: Partial<Settings>) {
  return Object.fromEntries(emailLimits.map(({ key, fallback }) => [key, settings?.[key] || fallback]));
}

export function emailErrors(baseline: Partial<Settings>, draft: SettingsDraft) {
  const errors: Partial<Record<EmailLimitKey, string>> = {};
  for (const { key, limit } of emailLimits) {
    const value = draft[key];
    if (value === undefined || value === baseline[key]) continue;
    if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > limit) {
      errors[key] = `Enter a whole number from 1 to ${limit.toLocaleString("en-US")}.`;
    }
  }
  return errors;
}
