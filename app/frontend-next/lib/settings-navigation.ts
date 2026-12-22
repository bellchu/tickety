export const SETTINGS_TABS = [
  { id: "overview", label: "Overview", hash: "settings-status", description: "Readiness and administration entry points" },
  { id: "ai", label: "AI", hash: "settings-ai", description: "Models, global automation switches, and maintenance" },
  { id: "integrations", label: "Integrations", hash: "settings-ticketing", description: "Ticket sources, Confluence, SLA, and identities" },
  { id: "workspace", label: "Workspace", hash: "settings-workspace", description: "Branding, ticket taxonomy and notifications" },
  { id: "email", label: "Email", hash: "settings-email", description: "Outbound delivery and sender identity" },
  { id: "access", label: "Access", hash: "settings-access", description: "Authentication, SSO, users, and roles" },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

const SECTION_TABS = {
  "settings-automation": "ai",
  "settings-ai-maintenance": "ai",
  "settings-categories": "workspace",
  "settings-notifications": "workspace",
  "settings-priorities": "workspace",
  "settings-sla": "integrations",
  "settings-directory": "integrations",
  "settings-system": "ai",
} satisfies Record<string, SettingsTabId>;

export function settingsTabFromHash(hash: string) {
  const section = hash.replace(/^#/, "");
  const tab = SETTINGS_TABS.find((item) => item.hash === section)?.id
    ?? (Object.hasOwn(SECTION_TABS, section) ? SECTION_TABS[section as keyof typeof SECTION_TABS] : null);
  return {
    tab: tab ?? "overview",
    target: section === "settings-system" ? "settings-ai" : tab ? section : null,
  };
}

export function settingsKeyboardTab(index: number, key: string) {
  const count = SETTINGS_TABS.length;
  switch (key) {
    case "Home": return SETTINGS_TABS[0];
    case "End": return SETTINGS_TABS[count - 1];
    case "ArrowRight": return SETTINGS_TABS[(index + 1) % count];
    case "ArrowLeft": return SETTINGS_TABS[(index + count - 1) % count];
    default: return null;
  }
}

export function settingsReview<Key extends string>(
  section: (typeof SETTINGS_TABS)[number]["hash"] | keyof typeof SECTION_TABS,
  fields: readonly { key: Key; label: string }[],
  errors: Partial<Record<Key, string>>,
) {
  const field = fields.find(({ key }) => errors[key]);
  if (!field) return;
  return {
    hash: `#${section}`,
    tab: settingsTabFromHash(section).tab,
    target: `settings-${field.key}`,
    message: `Review ${field.label}${section === "settings-sla" ? " SLA" : ""}`,
  };
}
