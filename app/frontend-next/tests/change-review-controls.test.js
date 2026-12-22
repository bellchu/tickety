const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const approvals = loadPureTs("change-approval.ts");
const { ApprovalRow } = loadComponentTs("changes/ApprovalRow.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  "@/components/ui": { Button: "button", ListText: "list-text" },
  "@/lib/change-approval": approvals,
  "@/lib/utils": { cn: require("clsx").clsx },
});

test("reviewer options exclude the requester and loaded reviewers by identity across pages", () => {
  const users = ["one", "two", "three", "four", "five"].map(id => ({ id, name: "J. Doe" }));
  for (const requester of [null, ...users.map(user => user.id)]) {
    for (let mask = 0; mask < 2 ** users.length; mask++) {
      const assigned = users.filter((_, index) => mask & (1 << index));
      const rows = assigned.map((user, i) => ({ approver_id: user.id, decision: i % 2 ? "approved" : null }));
      rows.push({ approver_id: null, decision: "approved" });
      const list = approvals.availableApprovers(users, { requested_by: requester }, rows);
      assert.deepEqual(list, users.filter(user => user.id !== requester && !assigned.includes(user)));
    }
  }
});

test("review buttons name the reviewer, display the action and dispatch only that decision", () => {
  const decisions = [];
  const approval = { approver_name: "Taylor Snow", decision: "pending" };
  const row = ApprovalRow({ approval, canDecide: true, pending: false, onDecision: value => decisions.push(value) });
  const buttons = descendants(row, "button");
  assert.deepEqual(buttons.map(button => button.props.children), ["Approve", "Reject"]);
  for (const { props } of buttons) {
    assert.equal(props["aria-label"], props.children + " for Taylor Snow");
    assert.equal(props["aria-haspopup"], "dialog");
    assert.equal(props.disabled, false);
    props.onClick();
  }
  assert.deepEqual(decisions, ["approved", "rejected"]);
});

test("only actionable reviews display buttons and pending writes disable both controls", () => {
  for (const decision of [null, "pending", "approved", "rejected"]) {
    for (const canDecide of [true, false]) {
      const approval = { decision, approver_name: "Taylor Snow" };
      const buttons = descendants(ApprovalRow({ approval, canDecide, pending: true }), "button");
      assert.equal(buttons.length, canDecide && [null, "pending"].includes(decision) ? 2 : 0);
      assert.ok(buttons.every(button => button.props.disabled));
    }
  }
});
