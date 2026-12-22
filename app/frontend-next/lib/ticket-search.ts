export function ticketSearchState(raw: string, applied: string) {
  const term = raw.trim();
  const error = term.includes("\0") ? "Remove the null character to search."
    : Array.from(term).length > 200 ? "Use 200 characters or fewer to search."
    : undefined;
  return { error, ready: !error && term === applied };
}
