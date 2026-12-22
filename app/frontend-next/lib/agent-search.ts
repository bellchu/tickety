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
