import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button, ListText } from "@/components/ui";
import { approvalDisplayName, isPendingApproval, type ChangeDecision } from "@/lib/change-approval";
import type { ChangeApproval } from "@/lib/types";
import { cn } from "@/lib/utils";

type ApprovalRowProps = {
  approval: ChangeApproval;
  canDecide: boolean;
  pending: boolean;
  onDecision: (value: ChangeDecision) => void;
};

function decisionStyle(value: string | null) {
  if (value === "approved") return "border-moss-500/30 bg-moss-500/10 text-moss-700";
  if (value === "rejected") return "border-rust-400/30 bg-rust-400/10 text-rust-600";
  return "border-linen-500 bg-linen-100 text-ink-600";
}

export function ApprovalRow({ approval, canDecide, pending, onDecision }: ApprovalRowProps) {
  const name = approvalDisplayName(approval);
  const awaiting = isPendingApproval(approval);
  const recorded = approval.decision === "approved" || approval.decision === "rejected";
  return (
    <div className="flex min-w-0 flex-col gap-3 p-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <ListText text={name} lines={2} className="text-sm font-medium text-ink-700" />
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
          {awaiting ? (
            <span className="text-xs text-ink-600">Pending decision</span>
          ) : (
            <span className={cn("rounded-xl border px-2 py-0.5 text-xs font-medium capitalize", decisionStyle(approval.decision))}>
              {recorded ? approval.decision : "Recorded"}
            </span>
          )}
          {approval.comment && <ListText text={approval.comment} lines={2} className="min-w-0 text-xs text-ink-600" />}
        </div>
      </div>
      {awaiting && canDecide && (
        <div className="grid shrink-0 grid-cols-2 gap-2">
          <Button
            aria-haspopup="dialog"
            aria-label={`Approve for ${name}`}
            variant="secondary"
            size="sm"
            leadingIcon={<ThumbsUp aria-hidden="true" className="h-4 w-4" />}
            disabled={pending}
            onClick={() => onDecision("approved")}
            className="border-moss-500/40 px-2 text-moss-700 hover:bg-moss-500/10 sm:min-h-11 md:min-h-9 md:px-3"
          >
            Approve
          </Button>
          <Button
            aria-haspopup="dialog"
            aria-label={`Reject for ${name}`}
            variant="secondary"
            size="sm"
            leadingIcon={<ThumbsDown aria-hidden="true" className="h-4 w-4" />}
            disabled={pending}
            onClick={() => onDecision("rejected")}
            className="border-rust-400/40 px-2 text-rust-600 hover:bg-rust-400/10 sm:min-h-11 md:min-h-9 md:px-3"
          >
            Reject
          </Button>
        </div>
      )}
    </div>
  );
}
