const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { AssetActions, assetLabel } = loadComponentTs("assets/AssetActions.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  "@/components/ui/Button": { Button: "button" },
});

test("asset actions identify tagged and untagged records across the lifecycle", () => {
  for (const status of ["In Use", "Available", "Broken", "Lost", "Retired"]) {
    for (const tag of [null, "", "IT-0042"]) {
      const asset = { id: "record", name: "Laptop", status, asset_tag: tag };
      const name = tag ? "Laptop (IT-0042)" : "Laptop";
      assert.equal(assetLabel(asset), name);
      const events = [];
      const actions = AssetActions({
        asset,
        onEdit: target => events.push(["Edit", target]),
        onRetire: target => events.push(["Retire", target]),
      });
      const buttons = descendants(actions, "button");
      const expected = status === "Retired" ? ["Edit"] : ["Edit", "Retire"];
      assert.deepEqual(buttons.map(button => button.props.children), expected);
      for (const { props } of buttons) {
        assert.equal(props["aria-label"], `${props.children} ${name}`);
        assert.equal(props["aria-haspopup"], "dialog");
        props.onClick();
      }
      assert.deepEqual(events, expected.map(action => [action, asset]));
    }
  }
});
