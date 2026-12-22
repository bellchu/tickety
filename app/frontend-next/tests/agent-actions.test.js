const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { AgentActions } = loadComponentTs("admin/AgentActions.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui/Button": { Button: "button" },
});

test("roster actions identify same-name agents and only gate identity changes on mapping availability", () => {
  for (const disabled of [true, false]) {
    const names = new Set();
    for (const email of ["alex@example.com", "alex@example.org", null]) {
      const user = { id: "local-alex", name: "Alex", email };
      const calls = [];
      const tree = AgentActions({
        user, disabled,
        onLink: () => calls.push("link"),
        onEdit: () => calls.push("edit"),
        onDeactivate: () => calls.push("deactivate"),
      });
      const controls = descendants(tree, "button").map(button => button.props);
      assert.deepEqual(controls.map(button => button.children), ["Identity", "Edit", "Deactivate"]);
      assert.deepEqual(controls.map(button => !!button.disabled), [disabled, false, false]);
      for (const button of controls) {
        const label = button["aria-label"];
        assert.ok(label.endsWith(`Alex (${email || user.id})`));
        assert.ok(label.toLowerCase().includes(button.children.toLowerCase()));
        assert.equal(button["aria-haspopup"], "dialog");
        names.add(label);
        if (!button.disabled) button.onClick();
      }
      assert.deepEqual(calls, disabled ? ["edit", "deactivate"] : ["link", "edit", "deactivate"]);
    }
    assert.equal(names.size, 9);
  }
});
