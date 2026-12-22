import type { AuthContext, ChangeApproval, ChangeRecord } from "./types";

export const APPROVAL_OPEN_STATUSES = new Set(["Draft", "Submitted", "CAB Review"]);
export type ChangeDecision = "approved" | "rejected";

export function approvalDisplayName(approval: ChangeApproval) {
  return approval.approver_name || approval.approver_id || "Deleted account";
}

export function isPendingApproval(approval: ChangeApproval) {
  return !approval.decided_at && (approval.decision === null || approval.decision === "pending");
}

export function canDecideChangeApproval(
  user: AuthContext | undefined,
  change: ChangeRecord,
  approval: ChangeApproval,
): boolean {
  if (!user?.is_active || !approval.approver_id || user.id === change.requested_by) return false;
  if (approval.change_id !== change.id || !APPROVAL_OPEN_STATUSES.has(change.status)) return false;
  return isPendingApproval(approval) && (approval.approver_id === user.id || user.role.toLowerCase() === "admin");
}
