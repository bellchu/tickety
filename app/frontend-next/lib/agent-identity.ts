import type { ExternalUserRecord, UserExternalIdentityLink } from "./types";

export function providerSelection(
  users: readonly ExternalUserRecord[],
  links: readonly UserExternalIdentityLink[],
  userId: string,
  selectedId: string,
) {
  const linked = new Set(links.map(link => link.external_user_id));
  const choices = users.filter(user => user.active && user.user_type === "agent" && !linked.has(user.id));
  const selected = choices.find(user => user.id === selectedId);
  const replacing = selected && links.find(link =>
    link.user_id === userId && link.binding_id === selected.binding_id && link.provider === selected.provider
  );
  return { choices, selected, replacing };
}

export function providerAvailability(count: number, total: number, hasMore: boolean, search: string) {
  if (hasMore) {
    return count
      ? `Showing ${count} of ${total.toLocaleString()} available agents. Refine your search to see other matches.`
      : "More results are available. Refine your search to find an unlinked agent.";
  }
  if (count) return `${count} ${count === 1 ? "agent" : "agents"} available`;
  return search
    ? "No available agents match. Try a different name, email, title or provider ID."
    : "No unlinked agents are available. Refresh the directory to check for new agents.";
}
