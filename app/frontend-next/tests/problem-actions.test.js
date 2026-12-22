const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { ProblemTitle, ProblemActions } = loadComponentTs("problems/ProblemActions.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui/Button": { Button: "button" },
  "@/components/ui/DataList": { ListText: "list-text" },
});

test("the title opens details and register controls distinguish matching problem titles", () => {
  for (const id of ["d12bc775-01", "4a2f41cc-02"]) {
    const problem = { id, title: "VPN outage" };
    const events = [];
    const title = ProblemTitle({ problem, onView: () => events.push("View") });
    const actions = ProblemActions({
      problem,
      onEdit: () => events.push("Edit"),
      onDelete: () => events.push("Delete"),
    });
    const buttons = [...descendants(title, "button"), ...descendants(actions, "button")];
    assert.equal(descendants(title, "list-text")[0].props.text, problem.title);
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
