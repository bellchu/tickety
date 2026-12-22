const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadPureTs } = require("./helpers/load-pure-ts");
const { canDecideChangeApproval } = loadPureTs("change-approval.ts");
const changesPage = fs.readFileSync(path.join(__dirname, "..", "app", "changes", "page.tsx"), "utf8");

test("change register loads the current identity before exposing management actions", () => {
  assert.match(changesPage, /queryKey: \["auth-me"\], queryFn: api\.getAuthMe, retry: false/);
  assert.match(changesPage, /const verifiedCurrentUser = authQuery\.isError \? undefined : authQuery\.data/);
  assert.match(changesPage, /canManageChangeRecords\(verifiedCurrentUser\)/);
  assert.match(changesPage, /\["admin", "supervisor"\]\.includes\(user\.role\.toLowerCase\(\)\)/);
  assert.match(changesPage, /queryKey: \["users", "change-options"\][^\n]+getUsersPage\(\{ isActive: true, limit: 200 \}\)[^\n]+enabled: canManageChanges/);
  assert.match(changesPage, /actions=\{canManageChanges \?/);
  assert.match(changesPage, /canEdit=\{canManageChanges && !TERMINAL_STATUSES\.has\(change\.status\)\}/);
  assert.match(changesPage, /canDelete=\{canManageChanges && change\.status === "Draft"\}/);
  assert.match(changesPage, /\{canManageChanges && <ChangeFormDialog/);
  assert.match(changesPage, /\{canManageChanges && deleting && \(\s*<ChangeConfirmation\s+action="delete"/);
  assert.match(changesPage, /remains available in read-only mode until your access can be verified/);
});

test("approval decisions require a pending review, an open change and an authorized non-requester", () => {
  const open = ["Draft", "Submitted", "CAB Review"];
  const statuses = [...open, "Approved", "In Progress", "Completed", "Rejected", "Cancelled", "Unknown"];
  for (const status of statuses) {
    for (const decision of [null, "pending", "approved", "rejected", "unknown"]) {
      for (const decided_at of [null, "2026-12-22T10:00:00Z"]) {
        for (const role of ["admin", "supervisor", "agent"]) {
          for (const id of ["reviewer", "other", "requester"]) {
            for (const is_active of [true, false]) {
              const user = { id, role, is_active };
              const change = { id: "a", status, requested_by: "requester" };
              const approval = { change_id: "a", approver_id: "reviewer", decision, decided_at };
              const eligible = is_active && (id === "reviewer" || (id === "other" && role === "admin"));
              const pending = [null, "pending"].includes(decision) && decided_at === null;
              assert.equal(canDecideChangeApproval(user, change, approval), open.includes(status) && eligible && pending);
            }
          }
        }
      }
    }
  }
  assert.match(changesPage, /canDecide=\{!refreshFailed && canDecideChangeApproval\(currentUser, current, approval\)\}/);
  assert.match(changesPage, /!decisionAllowed .*?throw new Error/);
});

test("decisions cannot transfer between changes or bypass a requester conflict", () => {
  const change = { id: "a", status: "Submitted", requested_by: "requester" };
  const admin = { id: "requester", role: "admin", is_active: true };
  const approval = { change_id: "a", approver_id: "requester", decision: null };
  assert.equal(canDecideChangeApproval(admin, change, approval), false);
  assert.equal(canDecideChangeApproval(undefined, change, approval), false);
  assert.equal(canDecideChangeApproval({ ...admin, id: "other" }, change, { ...approval, change_id: "b" }), false);
});

test("change controls expose only canonical forward lifecycle actions", () => {
  assert.match(changesPage, /const TERMINAL_STATUSES = new Set\(\["Completed", "Rejected", "Cancelled"\]\)/);
  assert.match(changesPage, /const CREATE_STATUSES = \["Draft", "Submitted"\]/);
  assert.match(changesPage, /Draft: \["Submitted", "Cancelled"\]/);
  assert.match(changesPage, /"In Progress": \["Completed", "Cancelled"\]/);
  assert.match(changesPage, /\? \[change\.status, \.\.\.\(CHANGE_TRANSITIONS\[change\.status\] \?\? \[\]\)\]/);
  assert.match(changesPage, /change\?\.priority \?\? "P2"/);
  assert.doesNotMatch(changesPage, /<option value="">Not set<\/option>/);
  assert.match(changesPage, /isEligibleOperationalUser/);
});

test("approver assignment remains a manager-only write action", () => {
  assert.match(changesPage, /const canAssign = canManage && APPROVAL_OPEN_STATUSES\.has\(current\.status\)/);
  assert.match(changesPage, /\{canAssign && \(\s*<div className="flex gap-2">/);
  assert.match(changesPage, /canAssign && usersUnavailable &&/);
  assert.match(changesPage, /canAssign && addMutation\.error &&/);
  assert.match(changesPage, /description=\{canAssign && !assignmentDisabled \? "Add the first reviewer/);
});

test("change register pages and searches on the server without hiding CAB review", () => {
  assert.match(changesPage, /useInfiniteQuery\(\{/);
  assert.match(changesPage, /api\.getChangesPage\(\{ status: statusFilter \|\| undefined, search: debouncedSearch \|\| undefined, limit: 25, offset: pageParam \}\)/);
  assert.match(changesPage, /setDebouncedSearch\(search\.trim\(\)\), 300/);
  assert.match(changesPage, /"CAB Review"/);
  assert.match(changesPage, /Load more changes/);
  assert.match(changesPage, /APPROVAL_OPEN_STATUSES\.has\(current\.status\)/);
});
