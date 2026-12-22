import type { QueryClient } from "@tanstack/react-query";
import type { Settings } from "./types";

const API_READ_ONLY_KEYS = new Set([
  "APP_MODE",
  "TICKETY_ADMIN_SETTINGS_PORTAL_ENABLED",
  "DATABASE_URL",
  "NEXT_PUBLIC_API_URL",
  "NEXT_PUBLIC_WS_URL",
  "LLM_ALLOW_PRIVATE_ENDPOINTS",
  "LLM_ALLOW_INSECURE_ENDPOINTS",
  "LLM_ALLOWED_PROVIDER_HOSTS",
  "TICKET_RAG_SCOPE_KEY",
  "TICKET_RAG_V2_SCOPE_ALLOWLIST",
]);

const SSO_PORTAL_KEYS = new Set([
  "SSO_ENABLED", "SSO_PROVIDER", "SSO_ENTRA_TENANT_ID", "SSO_OKTA_DOMAIN",
  "SSO_OKTA_AUTH_SERVER_ID", "SSO_CLIENT_ID", "SSO_CLIENT_SECRET",
  "SSO_DISCOVERY_URL", "SSO_ALLOWED_DOMAINS", "SSO_ALLOWED_GROUP_IDS",
  "SSO_AUTO_PROVISION",
]);

export type SettingsDraft = Record<string, string>;

export const FRESHSERVICE_DEFAULT_SCOPES = "freshservice.tickets.view freshservice.tickets.conversations.view freshservice.agents.manage freshservice.requesters.view";

export function withProviderDefaults(baseline: Partial<Settings>, draft: SettingsDraft): SettingsDraft {
  if (draft.ITSM_PROVIDER !== "freshservice" || baseline.ITSM_PROVIDER === "freshservice") return draft;
  const defaults: SettingsDraft = {
    SYNC_INTERVAL_SECONDS: "60",
    FRESHSERVICE_TICKET_INCLUDES: "stats,requester",
    FRESHSERVICE_OAUTH_SCOPES: FRESHSERVICE_DEFAULT_SCOPES,
    FRESHWORKS_ORG_DOMAIN: draft.FRESHSERVICE_DOMAIN ?? baseline.FRESHSERVICE_DOMAIN ?? "",
  };
  const next = { ...draft };
  for (const [key, value] of Object.entries(defaults)) {
    if (value && !baseline[key] && !Object.hasOwn(draft, key)) next[key] = value;
  }
  return next;
}

export const settingsSaveKey = ["save-settings"];

export function pendingSettings(client: QueryClient) {
  return client.getMutationCache().find<Settings, Error, SettingsDraft>({
    mutationKey: settingsSaveKey,
    status: "pending",
  })?.state.variables;
}

export function editSettings(
  baseline: Partial<Settings>,
  current: SettingsDraft,
  changes: SettingsDraft,
  pending?: SettingsDraft,
) {
  const next = { ...current };
  for (const [key, value] of Object.entries(changes)) {
    const original = baseline[key] ?? "";
    const secret = typeof baseline[`${key}__set`] === "boolean" || original === "****";
    const noReplacement = secret && (!value || value.includes("****"));
    if (noReplacement || (value === original && !Object.hasOwn(pending ?? {}, key))) {
      delete next[key];
    } else {
      next[key] = value;
    }
  }
  return next;
}

export function settingsPayload(baseline: Partial<Settings>, draft: SettingsDraft) {
  return Object.fromEntries(Object.entries(draft).filter(([key, value]) => {
    if (value === baseline[key] || value.includes("****") || API_READ_ONLY_KEYS.has(key)) return false;
    if (value.trim()) return true;
    return key === "SENDGRID_REPLY_TO_EMAIL" || (SSO_PORTAL_KEYS.has(key) && key !== "SSO_CLIENT_SECRET");
  }));
}

export function remainingSettings(current: SettingsDraft, submitted: SettingsDraft) {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => value !== submitted[key]));
}
