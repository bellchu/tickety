const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { editSettings, remainingSettings, settingsPayload } = loadPureTs("settings-draft.ts");

function field() {
  let revealed = false;
  const { SecretField } = loadComponentTs("settings/SecretField.tsx", {
    react: {
      useId: () => "token",
      useState: () => [revealed, next => { revealed = next; }],
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/components/ui/Button": { Button: "button" },
  });
  return (value, disabled = false) => {
    const tree = SecretField({ label: "Jira API token", value, disabled });
    return {
      input: descendants(tree, "input")[0].props,
      label: descendants(tree, "label")[0].props,
      toggle: descendants(tree, "button")[0].props,
      group: descendants(tree, "div").find(node => node.props.onBlur).props,
      descriptions: descendants(tree, "span").map(node => node.props.id),
    };
  };
}

test("saved secrets never populate the input and labels identify the correct control", () => {
  const render = field();
  for (const value of ["****", "prefix****"]) {
    const { input, label, toggle, descriptions } = render(value);
    assert.equal(input.value, "");
    assert.equal(input.type, "password");
    assert.equal(input.placeholder, "Type to replace");
    assert.equal(label.htmlFor, input.id);
    assert.equal(label.children, "Jira API token");
    assert.ok(descriptions.includes(input["aria-describedby"]));
    assert.equal(toggle["aria-controls"], input.id);
    assert.equal(toggle["aria-label"], "Show Jira API token");
    assert.equal(toggle.disabled, true);
    assert.equal(descendants({ props: label }, "button").length, 0);
  }
});

test("masking, clearing or disabling the field ends a reveal before the next edit", () => {
  for (const reset of ["", undefined, "****", "partial****", "disabled"]) {
    const render = field();
    render("draft").toggle.onClick();
    const visible = render("draft");
    assert.equal(visible.input.type, "text");
    assert.equal(visible.input.value, "draft");
    assert.equal(visible.input.spellCheck, false);
    assert.equal(visible.toggle["aria-label"], "Hide Jira API token");
    const cleared = render(reset, reset === "disabled");
    assert.equal(cleared.input.type, "password");
    assert.equal(cleared.toggle.disabled, true);
    assert.equal(render("next").input.type, "password");
  }
});

test("focus can move between input and toggle, leaving or pressing Escape remasks the draft", () => {
  const render = field();
  const toggle = {};
  const currentTarget = { contains: node => node === toggle };
  for (const exit of [null, {}, "Escape", "Hide"]) {
    render("draft").toggle.onClick();
    render("draft").group.onBlur({ currentTarget, relatedTarget: toggle });
    render("draft").group.onKeyDown({ key: "ArrowLeft" });
    const visible = render("draft");
    assert.equal(visible.input.type, "text");
    if (exit === "Escape") visible.group.onKeyDown({ key: "Escape" });
    else if (exit === "Hide") visible.toggle.onClick();
    else visible.group.onBlur({ currentTarget, relatedTarget: exit });
    const hidden = render("draft");
    assert.equal(hidden.input.type, "password");
    assert.equal(hidden.input.value, "draft");
  }
});

test("removing a replacement restores the saved state without resubmitting or losing other edits", () => {
  for (const stored of [true, false]) {
    const baseline = { SENDGRID_API_KEY: stored ? "****" : "", SENDGRID_API_KEY__set: stored };
    const sent = { SENDGRID_API_KEY: "first" };
    const other = { ORG_NAME: "Workspace" };
    for (const pending of [undefined, sent]) {
      for (const value of ["", "****", "partial****", "next"]) {
        const draft = editSettings(baseline, { ...other, ...sent }, { SENDGRID_API_KEY: value }, pending);
        const expected = value === "next" ? { ...other, SENDGRID_API_KEY: "next" } : other;
        assert.deepEqual(draft, expected);
        assert.deepEqual(settingsPayload(baseline, remainingSettings(draft, sent)), expected);
      }
    }
  }
});
