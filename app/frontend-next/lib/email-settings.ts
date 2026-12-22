import type { Settings } from "./types";
import type { SettingsDraft } from "./settings-draft";

export const emailLimits = [
  { key: "EMAIL_SENDS_PER_MINUTE", label: "Sends per user / minute", limit: 60, fallback: "5" },
  { key: "EMAIL_RECIPIENTS_PER_DAY", label: "Recipients per user / day", limit: 10000, fallback: "500" },
] as const;

export const senderFields = [
  { key: "SENDGRID_FROM_EMAIL", label: "Verified sender email", placeholder: "support@example.com" },
  { key: "SENDGRID_FROM_NAME", label: "Sender name", placeholder: "Tickety OPS Tower" },
  { key: "SENDGRID_REPLY_TO_EMAIL", label: "Reply-to email", placeholder: "helpdesk@example.com" },
] as const;

export const emailFields = [...senderFields, ...emailLimits];
export type EmailField = (typeof emailFields)[number];

function validMailbox(value: string) {
  if (value.length > 320) return false;
  const [mailbox, domain, extra] = value.split("@");
  if (!mailbox || !domain || extra !== undefined) return false;
  const parts = domain.split(".");
  const suffix = parts.pop() ?? "";
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(mailbox)
    && parts.length > 0
    && parts.every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
    && /^[a-z]{2,63}$/i.test(suffix);
}

function senderError(key: (typeof senderFields)[number]["key"], value: string) {
  if (value.includes("****")) return "Replace the masked value or undo this change.";
  if (!value) return key === "SENDGRID_REPLY_TO_EMAIL" ? undefined : "Enter a replacement or undo this change.";
  if (key === "SENDGRID_FROM_NAME") {
    const normalized = value.replace(/\s+/g, " ");
    if (Array.from(normalized).length > 100) return "Use up to 100 characters.";
    if (Array.from(normalized).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
      return "Remove control characters from the sender name.";
    }
  } else if (!validMailbox(value)) {
    return "Enter one address, like help@example.com.";
  }
}

export function emailDefaults(settings?: Partial<Settings>) {
  return Object.fromEntries(emailLimits.map(({ key, fallback }) => [key, settings?.[key] || fallback]));
}

export function emailErrors(baseline: Partial<Settings>, draft: SettingsDraft) {
  const errors: Partial<Record<EmailField["key"], string>> = {};
  for (const { key } of senderFields) {
    const value = draft[key];
    if (value === undefined || value === (baseline[key] ?? "")) continue;
    const error = senderError(key, value.trim());
    if (error) errors[key] = error;
  }
  for (const { key, limit } of emailLimits) {
    const value = draft[key];
    if (value === undefined || value === baseline[key]) continue;
    if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > limit) {
      errors[key] = `Enter a whole number from 1 to ${limit.toLocaleString("en-US")}.`;
    }
  }
  return errors;
}
