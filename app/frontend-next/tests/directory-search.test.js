const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { DirectorySearch } = loadComponentTs("settings/DirectorySearch.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/lib/agent-search": loadPureTs("agent-search.ts"),
  "@/components/ui/Button": { Button: "button" },
  "@/components/ui/SearchField": { SearchField: "search-field" },
});

function render(value, applied = "Robin") {
  const events = [];
  const form = DirectorySearch({
    value, applied,
    onChange: text => events.push(["change", text]),
    onApply: text => events.push(["apply", text]),
  });
  const field = descendants(form, "search-field")[0].props;
  const submit = descendants(form, "button")[0].props;
  return { events, field, form, submit };
}

test("the directory form blocks invalid terms for both keyboard and button submission", () => {
  for (const symbol of ["a", "李", "📨", "\0"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const term = symbol.repeat(length);
      const { form, submit, field, events } = render("  " + term + " ");
      const invalid = term.includes("\0") || length > 200;
      assert.equal(form.props.role, "search");
      assert.equal(submit.type, "submit");
      assert.equal(submit.disabled, invalid);
      assert.equal(Boolean(field.error), invalid);
      form.props.onSubmit({ preventDefault: () => events.push("prevent") });
      assert.deepEqual(events, invalid ? ["prevent"] : ["prevent", ["apply", term]]);
    }
  }
});

test("an edited search identifies the applied term and clearing it removes only the search", () => {
  for (const applied of ["", "Robin"]) {
    const { field, form, events } = render("Alex", applied);
    const hint = descendants(form, "p").at(-1);
    assert.match(hint.props.children.join(""), applied ? /Robin/ : /Press Search to apply/);
    field.onChange("Alex L");
    assert.deepEqual(events, [["change", "Alex L"]]);
    field.onChange("");
    assert.deepEqual(events.slice(1), applied ? [["change", ""], ["apply", ""]] : [["change", ""]]);
  }
});
