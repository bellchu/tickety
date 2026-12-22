import { useRef, type RefObject } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/ui";
import { api } from "@/lib/api";
import type { UserOut } from "@/lib/types";

const actions = {
  deactivate: {
    title: "Deactivate agent access?",
    description: "This agent will lose access and leave the active roster. Their work history will remain available. An administrator can reactivate the account later.",
    confirm: "Deactivate agent",
    pending: "Deactivating…",
    result: "Deactivated",
  },
  reactivate: {
    title: "Reactivate agent access?",
    description: "This agent will return to the active roster and regain access with the role shown above.",
    confirm: "Reactivate agent",
    pending: "Reactivating…",
    result: "Reactivated",
  },
  purge: {
    title: "Permanently purge this account?",
    description: "This permanently deletes the account, sign-in data, SSO links, recognitions, time entries and pending approvals. Past decisions and other retained history will lose their link to this account. This cannot be undone.",
    confirm: "Permanently purge",
    pending: "Purging…",
    result: "Permanently purged",
  },
};

export type AgentAccessChange = { action: keyof typeof actions; user: UserOut };

interface AgentAccessDialogProps {
  change: AgentAccessChange;
  rosterRef: RefObject<HTMLElement | null>;
  onCancel: () => void;
  onSaved: (message: string) => void;
}

export function AgentAccessDialog({ change, rosterRef, onCancel, onSaved }: AgentAccessDialogProps) {
  const { action, user } = change;
  const copy = actions[action];
  const identifier = user.email || user.id;
  const returnFocusRef = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async () => {
      switch (action) {
        case "deactivate":
          await api.deleteUser(user.id);
          break;
        case "reactivate":
          await api.updateUser(user.id, { is_active: true });
          break;
        case "purge":
          await api.purgeUser(user.id);
          break;
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard"] }),
      ]);
      returnFocusRef.current = rosterRef.current;
      onSaved(`${copy.result} ${user.name} (${identifier}).`);
    },
  });

  return (
    <ConfirmDialog
      open
      title={copy.title}
      description={(
        <>
          <span className="mt-2 block font-semibold text-ink-700">{user.name} · {user.role}</span>
          <span className="block">{identifier}</span>
          <span className="mt-3 block">{copy.description}</span>
        </>
      )}
      destructive={action !== "reactivate"}
      confirmLabel={copy.confirm}
      pendingLabel={copy.pending}
      failureMessage={mutation.error?.message}
      returnFocusRef={returnFocusRef}
      onOpenChange={(open) => { if (!open) onCancel(); }}
      onConfirm={() => mutation.mutateAsync()}
    />
  );
}
