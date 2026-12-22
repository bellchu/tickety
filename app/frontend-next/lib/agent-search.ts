const MAX_SEARCH_LENGTH = 200;

export function agentSearch(input: string, applied: string) {
  const term = input.trim();
  const error = term.includes("\0")
    ? "Remove the null character to search."
    : Array.from(term).length > MAX_SEARCH_LENGTH
      ? `Use ${MAX_SEARCH_LENGTH} characters or fewer to search.`
      : undefined;
  return { term, error, pending: !error && term !== applied };
}

export function rosterCount(
  count: number,
  query: { isLoading: boolean; isError: boolean; hasNextPage: boolean },
  pending: boolean,
) {
  if (pending || query.isLoading) return null;
  if (query.isError) return "Unavailable";
  return `${count.toLocaleString()}${query.hasNextPage ? "+" : ""}`;
}

export function directoryCount(offset: number, count: number, total: number) {
  if (!total) return "No matching identities";
  if (total === 1) return "1 matching identity";
  const first = (offset + 1).toLocaleString();
  const last = Math.min(offset + count, total).toLocaleString();
  return `Showing ${first === last ? first : first + "–" + last} of ${total.toLocaleString()} identities`;
}
