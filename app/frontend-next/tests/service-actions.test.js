const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { CatalogActions, RequestActions, requestActions } = loadComponentTs("services/ServiceActions.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  "@/components/ui/Button": { Button: "button" },
});

test("catalog actions distinguish deactivation from deletion", () => {
  const service = { id: "S1", name: "Team laptop" };
  const events = [];
  const actions = CatalogActions({
    service,
    onEdit: item => events.push(["edit", item]),
    onDeactivate: item => events.push(["deactivate", item]),
  });
  const buttons = descendants(actions, "button");
  assert.deepEqual(buttons.map(button => button.props.children), ["Edit", "Deactivate"]);
  for (const { props } of buttons) {
    assert.equal(props["aria-label"], `${props.children} Team laptop`);
    assert.equal(props["aria-haspopup"], "dialog");
    props.onClick();
  }
  assert.deepEqual(events, [["edit", service], ["deactivate", service]]);
});

test("request actions identify the ticket and match the permitted approval and fulfillment states", () => {
  const expected = {
    pending: ["approve", "reject"],
    approved: ["fulfill", "cancel"],
    not_required: ["fulfill", "cancel"],
  };
  for (const approval_status of ["pending", "approved", "rejected", "not_required", "unknown"]) {
    for (const fulfillment_status of ["pending", "fulfilled", "cancelled", "unknown"]) {
      for (const pending of [true, false]) {
        const request = { approval_status, fulfillment_status, service_name: "Laptop", ticket_id: "HD-51" };
        const events = [];
        const actions = RequestActions({ request, pending, onAction: action => events.push(action) });
        const buttons = descendants(actions, "button");
        const choices = fulfillment_status === "pending" ? expected[approval_status] ?? [] : [];
        assert.deepEqual(buttons.map(button => button.props.children), choices.map(kind => requestActions[kind].label));
        for (const { props } of buttons) {
          assert.equal(props["aria-label"], `${props.children} for Laptop, ticket HD-51`);
          assert.equal(props["aria-haspopup"], "dialog");
          assert.equal(props.disabled, pending);
          if (!pending) props.onClick();
        }
        assert.deepEqual(events, pending ? [] : choices.map(kind => ({ request, kind })));
      }
    }
  }
});

test("request confirmation states the linked ticket outcome before submission", () => {
  for (const [kind, effect, destructive, busy] of [
    ["approve", /Pending Fulfillment/, false, "Approving…"],
    ["reject", /cancel fulfillment and the linked ticket/, true, "Rejecting…"],
    ["fulfill", /resolve the linked ticket/, false, "Fulfilling…"],
    ["cancel", /cancel the linked ticket/, true, "Cancelling…"],
  ]) {
    const action = requestActions[kind];
    assert.match(action.consequence, effect);
    assert.equal(action.destructive, destructive);
    assert.equal(action.pendingLabel, busy);
  }
});
