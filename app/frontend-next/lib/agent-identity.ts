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
