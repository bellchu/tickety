export function ticketSearchState(raw: string, applied: string, maxLength = 200) {
  const term = raw.trim();
  const error = term.includes("\0") ? "Remove the null character to search."
    : Array.from(term).length > maxLength ? `Use ${maxLength} characters or fewer to search.`
    : undefined;
  return { error, ready: !error && term === applied };
}
