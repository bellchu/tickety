import { useRef } from "react";
import { ConfirmDialog } from "@/components/ui/Dialog";
import type { Problem, Ticket } from "@/lib/types";

type ProblemConfirmationProps = {
  problem: Problem;
  successFocusRef: React.RefObject<HTMLElement | null>;
  onConfirm: (id: string) => Promise<unknown>;
  onClose: () => void;
} & ({ action: "delete" } | { action: "unlink"; ticket: Ticket });

export function ProblemConfirmation(props: ProblemConfirmationProps) {
  const { problem, onClose, onConfirm } = props;
  const returnFocusRef = useRef<HTMLElement>(null);
  const problemId = problem.id.slice(0, 8).toUpperCase();
  const ticket = props.action === "unlink" ? props.ticket : null;
  return (
    <ConfirmDialog
      open
      destructive
      returnFocusRef={returnFocusRef}
      title={ticket ? "Unlink ticket?" : "Delete problem?"}
      description={
        <>
          <span className="block font-mono text-xs text-ink-600">
            {ticket ? ticket.id : `Problem ${problemId}`}
          </span>
          <strong className="mt-1 block text-ink-800">{ticket ? ticket.subject : problem.title}</strong>
          <span className="mt-3 block">
            {ticket
              ? <>Remove the link to problem {problemId} ({problem.title}). The ticket itself will stay unchanged.</>
              : "This permanently deletes the problem and its links. All tickets are kept."}
          </span>
        </>
      }
      confirmLabel={ticket ? "Unlink ticket" : "Delete problem"}
      pendingLabel={ticket ? "Unlinking…" : "Deleting…"}
      onOpenChange={(open) => { if (!open) onClose(); }}
      onConfirm={async () => {
        await onConfirm(ticket ? ticket.id : problem.id);
        returnFocusRef.current = props.successFocusRef.current;
        onClose();
      }}
    />
  );
}
