const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

test("each provider group has one checked radio and distinct labels and descriptions", () => {
  let id = 0;
  const { ProviderChoices } = loadComponentTs("settings/ProviderChoices.tsx", {
    react: { useId: () => `group-${id++}` },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/lib/utils": { cn: require("clsx").clsx },
  });
  const options = [
    { value: "jira", label: "Jira Cloud", description: "Read-only project sync" },
    { value: "freshservice", label: "Freshservice", description: "Read-only system of record" },
    { value: "unavailable", label: "Unavailable", description: "Unavailable", disabled: true },
  ];
  const groups = new Set();
  for (const value of ["jira", "freshservice"]) {
    const changes = [];
    const tree = ProviderChoices({ legend: "Ticket provider", options, value, onChange: next => changes.push(next) });
    assert.equal(tree.type, "fieldset");
    assert.equal(descendants(tree, "legend")[0].props.children, "Ticket provider");
    const radios = descendants(tree, "input").map(node => node.props);
    assert.deepEqual(radios.filter(radio => radio.checked).map(radio => radio.value), [value]);
    const labels = descendants(tree, "label");
    assert.equal(labels.length, options.length);
    groups.add(radios[0].name);
    for (const [index, label] of labels.entries()) {
      const [input] = descendants(label, "input");
      const radio = input.props;
      const option = options[index];
      const text = id => descendants(label, "span").find(node => node.props.id === id).props.children;
      assert.equal(radio.type, "radio");
      assert.equal(radio.name, radios[0].name);
      assert.equal(radio.disabled, option.disabled);
      assert.equal(text(radio["aria-labelledby"]), option.label);
      assert.equal(text(radio["aria-describedby"]), option.description);
      if (!radio.disabled) radio.onChange();
    }
    assert.deepEqual(changes, ["jira", "freshservice"]);
  }
  assert.equal(groups.size, 2);
});
