const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { RegisterTitle, RegisterActions } = loadComponentTs("ui/RegisterActions.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui/Button": { Button: "button" },
  "@/components/ui/DataList": { ListText: "list-text" },
});

test("the title opens details and register controls distinguish matching record titles", () => {
  for (const id of ["d12bc775-01", "4a2f41cc-02"]) {
    const record = { id, title: "VPN outage" };
    const events = [];
    const title = RegisterTitle({ record, onView: () => events.push("View") });
    const actions = RegisterActions({
      record,
      onEdit: () => events.push("Edit"),
      onDelete: () => events.push("Delete"),
    });
    const buttons = [...descendants(title, "button"), ...descendants(actions, "button")];
    assert.equal(descendants(title, "list-text")[0].props.text, record.title);
    assert.deepEqual(buttons.slice(1).map(button => button.props.children), ["Edit", "Delete"]);
    const expected = ["View", "Edit", "Delete"];
    const label = `VPN outage (${id.slice(0, 8).toUpperCase()})`;
    assert.deepEqual(buttons.map(button => button.props["aria-label"]), expected.map(action => `${action} ${label}`));
    for (const button of buttons) {
      assert.equal(button.props["aria-haspopup"], "dialog");
      button.props.onClick();
    }
    assert.deepEqual(events, expected);
  }
});

test("a change beyond Draft exposes only Edit when deletion is unavailable", () => {
  const record = { id: "abc4567d-001", title: "Switch upgrade" };
  let edits = 0;
  const actions = RegisterActions({ record, onEdit: () => edits++ });
  const buttons = descendants(actions, "button");
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].props["aria-label"], "Edit Switch upgrade (ABC4567D)");
  buttons[0].props.onClick();
  assert.equal(edits, 1);
});
