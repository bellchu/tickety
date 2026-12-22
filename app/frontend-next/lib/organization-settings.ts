import type { Settings } from "./types";
import type { SettingsDraft } from "./settings-draft";

export const organizationFields = [
  { key: "ORG_NAME", label: "Organization Name", placeholder: "Your organization" },
  { key: "ORG_LOGO_URL", label: "Logo URL", placeholder: "https://example.com/logo.svg" },
  { key: "ORG_PRIMARY_COLOR", label: "Primary Color", placeholder: "#6B8E5A" },
] as const;

export type OrganizationKey = (typeof organizationFields)[number]["key"];

export function organizationColor(value: string) {
  const color = value.trim();
  return /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color) ? color : undefined;
}

function validLogo(value: string) {
  if (/[\s\\]/.test(value)) return false;
  if (/^\/[^/]/.test(value)) return true;
  if (!/^https:\/\/[^/]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

export function organizationErrors(baseline: Partial<Settings>, draft: SettingsDraft) {
  const errors: Partial<Record<OrganizationKey, string>> = {};
  for (const { key } of organizationFields) {
    const edit = draft[key];
    if (edit === undefined || edit === (baseline[key] ?? "")) continue;
    const value = edit.trim();
    if (!value || value.includes("****")) {
      errors[key] = "Enter a new value or undo this edit.";
    } else if (key === "ORG_LOGO_URL" && !validLogo(value)) {
      errors[key] = "Use https:// or a path like /logo.svg.";
    } else if (key === "ORG_PRIMARY_COLOR" && !organizationColor(value)) {
      errors[key] = "Use a hex color like #6B8E5A.";
    }
  }
  return errors;
}
