import type { EmailRecipient } from "./types";

export const MAX_RECIPIENTS = 50;

export function recipientSelection(selected: EmailRecipient[], matches: EmailRecipient[]) {
  const selectedIds = new Set(selected.map(person => person.id));
  const seen = new Set(selectedIds);
  const additions: EmailRecipient[] = [];
  for (const person of matches) {
    if (seen.has(person.id)) continue;
    if (seen.size === MAX_RECIPIENTS) break;
    seen.add(person.id);
    additions.push(person);
  }
  const full = selectedIds.size === MAX_RECIPIENTS;
  const partial = matches.some(person => !seen.has(person.id));
  const count = additions.length;
  const label = !matches.length ? "Add matches"
    : full ? "Limit reached"
    : count === 0 ? "All added"
    : `Add ${count} ${count === 1 ? "match" : "matches"}`;
  const hint = full ? "Remove a recipient to add someone else."
    : !partial ? ""
    : count === 1 ? "Only the first unselected match will be added."
    : `Only the first ${count} unselected matches will be added.`;
  return { selectedIds, additions, full, label, hint };
}
