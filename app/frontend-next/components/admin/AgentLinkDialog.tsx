import type { RefObject } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import type { ExternalUserRecord, UserExternalIdentityLink, UserOut } from "@/lib/types";

export interface AgentLinkChange {
  selected: ExternalUserRecord;
  replacing?: UserExternalIdentityLink;
}

interface AgentLinkDialogProps {
  change: AgentLinkChange;
  user: UserOut;
  returnFocusRef: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onConflict: (message: string) => void;
  onSaved: (message: string) => void;
}

export function AgentLinkDialog({ change, user, returnFocusRef, onCancel, onConflict, onSaved }: AgentLinkDialogProps) {
  const { selected, replacing } = change;
  const queryClient = useQueryClient();
  const account = user.email || user.id;
  const mutation = useMutation({
    mutationFn: () => api.setAgentIdentityLink(user.id, selected.id, replacing?.external_user_id ?? null),
    onSuccess: async (saved) => {
      queryClient.setQueriesData<UserExternalIdentityLink[]>({
        queryKey: ["agent-identity-links"],
        predicate: ({ queryKey }) => Array.isArray(queryKey[1]) && queryKey[1].includes(user.id),
      }, links => links && [...links.filter(link => link.id !== saved.id), saved]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["agent-identity-links"] }),
        queryClient.invalidateQueries({ queryKey: ["external-users", "agent-identity-picker"] }),
        queryClient.invalidateQueries({ queryKey: ["agent-workspace"] }),
      ]);
      onSaved(`Linked ${saved.external_name} (${saved.provider} #${saved.external_id}) to ${user.name} (${account}).`);
    },
    onError: async (error) => {
      if (!(error instanceof APIError) || ![404, 409].includes(error.status)) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["agent-identity-links"] }),
        queryClient.invalidateQueries({ queryKey: ["external-users"] }),
      ]);
      onConflict(error.message);
    },
  });

  return (
    <ConfirmDialog
      open
      title={replacing ? "Replace work identity?" : "Link work identity?"}
      description={(
        <>
          <span className="mt-2 block font-semibold text-ink-700">{user.name}</span>
          <span className="block">{account}</span>
          <span className="mt-3 block">This account will see personal and team tickets for this identity.</span>
          <span className="mt-2 block rounded-lg border border-linen-400 bg-linen-100 p-3">
            <span className="block font-semibold text-ink-700">{selected.name}</span>
            <span className="block">{selected.provider} #{selected.external_id}</span>
            {selected.email && <span className="block">{selected.email}</span>}
            <span className="block text-xs">Integration {selected.binding_id}</span>
          </span>
          {replacing && (
            <span className="mt-3 block">
              This replaces {replacing.external_name} ({replacing.provider} #{replacing.external_id}).
              Tickets visible only through that identity will leave this inbox.
            </span>
          )}
        </>
      )}
      confirmLabel={replacing ? "Replace identity" : "Link identity"}
      pendingLabel={replacing ? "Replacing…" : "Linking…"}
      failureMessage={mutation.error?.message}
      returnFocusRef={returnFocusRef}
      onOpenChange={(open) => { if (!open) onCancel(); }}
      onConfirm={async () => { await mutation.mutateAsync(); }}
    />
  );
}
