import { useRef } from "react";
import { ConfirmDialog } from "@/components/ui/Dialog";
import type { ChangeDecision } from "@/lib/change-approval";
import type { ChangeRecord } from "@/lib/types";

type ChangeConfirmationProps = {
  change: ChangeRecord;
  successFocusRef: React.RefObject<HTMLElement | null>;
  conflict: boolean;
  onConfirm: () => Promise<unknown>;
  onClose: (refresh: boolean) => void;
} & ({ action: "delete" } | { action: ChangeDecision; approver: string });

const labels = {
  delete: {
    title: "Delete draft change?",
    confirm: "Delete draft",
    pending: "Deleting…",
  },
  approved: {
    title: "Approve this change?",
    confirm: "Record approval",
    pending: "Approving…",
  },
  rejected: {
    title: "Reject this change?",
    confirm: "Record rejection",
    pending: "Rejecting…",
  },
};

export function ChangeConfirmation(props: ChangeConfirmationProps) {
  const { action, change, onClose, onConfirm } = props;
  const returnFocusRef = useRef<HTMLElement>(null);
  const label = labels[action];
  const conflictMessage = action === "delete"
    ? "Only untouched drafts can be deleted. Close this dialog to refresh the register."
    : "This decision is no longer available. Close this dialog to refresh the change.";
  return (
    <ConfirmDialog
      open
      title={label.title}
      description={
        <>
          <span className="block font-mono text-xs text-ink-600">Change {change.id.slice(0, 8).toUpperCase()}</span>
          <strong className="mt-1 block text-ink-800">{change.title}</strong>
          <span className="mt-3 block">
            {props.action === "delete" ? (
              "This permanently deletes the draft. Drafts with approval or ticket history are retained for audit."
            ) : (
              <>
                Record {action === "approved" ? "approval" : "rejection"} for <strong>{props.approver}</strong>.
                {action === "rejected" ? " This also rejects the change." : " This decision cannot be changed."}
              </>
            )}
          </span>
        </>
      }
      confirmLabel={label.confirm}
      pendingLabel={label.pending}
      failureMessage={props.conflict ? conflictMessage : undefined}
      destructive={action !== "approved"}
      returnFocusRef={returnFocusRef}
      onOpenChange={(open) => { if (!open) onClose(props.conflict); }}
      onConfirm={async () => {
        await onConfirm();
        returnFocusRef.current = props.successFocusRef.current;
        onClose(false);
      }}
    />
  );
}
