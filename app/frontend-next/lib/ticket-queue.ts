import type { TicketListParams, UserOut } from "./types";

export const MAX_TICKET_SEARCH = 200;
export const TICKET_SEARCH_ERROR = `Use ${MAX_TICKET_SEARCH} characters or fewer to search.`;

export function ticketSearch(input: string) {
  const term = input.trim();
  return { term, tooLong: Array.from(term).length > MAX_TICKET_SEARCH };
}

export function ticketQueueKey(account: string | undefined, params: TicketListParams) {
  return ["tickets", "queue", account, params] as const;
}

export function ticketPreferenceKey(prefix: string, account: string | undefined) {
  return account ? `${prefix}.${encodeURIComponent(account)}` : null;
}

export function readPreference(key: string | null): unknown {
  if (!key) return null;
  try {
    const stored = window.localStorage.getItem(key);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function writePreference(key: string | null, value: unknown) {
  if (!key) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function canAssignTicket(user: Pick<UserOut, "is_active" | "role">) {
  return user.is_active && ["agent", "supervisor", "admin"].includes(user.role.toLowerCase());
}

export function bulkTicketIds(pageIds: string[], selected: ReadonlySet<string>) {
  if (!selected.size || selected.size > 100) return [];
  const visible = pageIds.filter((id) => selected.has(id));
  return visible.length === selected.size ? visible : [];
}
