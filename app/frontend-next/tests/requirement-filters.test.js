const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { allRequirements, RequirementFilters, focusFilter } = loadComponentTs("requirements/RequirementFilters.tsx", {
  react: { useId: () => "search-help", useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui": { Button: "button" },
  "./fields": { inputStyle: "control", controlScrollMargins: "margins" },
});

function render(value, count, total) {
  const events = [];
  const tree = RequirementFilters({
    value,
    order: "priority",
    onChange: update => events.push(update),
    onOrder: update => events.push(update),
    sourceNames: new Map([["s", "Current procedure"]]),
    count, total, searchRef: { current: null },
  });
  return { tree, events, controls: descendants(tree, "select"), input: descendants(tree, "input")[0].props };
}

test("removing a source preserves every readiness and search combination and returns focus to the selector", () => {
  for (const filter of ["all", "review", "agreed", "questions", "delivery", "deferred"]) {
    for (const search of ["", "receipt", " request 😀 "]) {
      const { tree, events, controls } = render({ search, filter, sourceFilter: "s" }, 1, 3);
      controls[1].props.ref.current = { focus: () => events.push("focus"), scrollIntoView: ({ block }) => events.push(block) };
      descendants(tree, "button")[0].props.onClick();
      assert.deepEqual(events, [{ search, filter, sourceFilter: "" }, "focus", "center"]);
      assert.equal(controls[2].props.value, "priority");
    }
  }
});

test("the status reports filtered totals even with no search, including zero, singular and paged results", () => {
  for (const [count, total] of [[0, 0], [0, 1], [1, 1], [20, 21], [200, 200]]) {
    const { tree, input } = render(allRequirements, count, total);
    const status = descendants(tree, "p").filter(p => p.props.role === "status");
    assert.equal(status.length, 1);
    assert.match(renderToStaticMarkup(status[0]), new RegExp(count + " of " + total + "</strong> " + (total === 1 ? "requirement" : "requirements") + "<"));
    assert.equal(descendants(tree, "button").length, 0);
    assert.equal(input["aria-describedby"], descendants(tree, "p")[0].props.id);
  }
});

test("changing fields is independent and a full reset focuses search without modifying order", () => {
  const { input, controls, events } = render(allRequirements, 1, 2);
  input.onChange({ target: { value: "late" } });
  ["agreed", "s", "priority"].forEach((value, i) => controls[i].props.onChange({ target: { value } }));
  focusFilter({ focus: () => events.push("focus"), scrollIntoView: ({ block }) => events.push(block) });
  assert.deepEqual(events, [
    { search: "late", filter: "all", sourceFilter: "" },
    { search: "", filter: "agreed", sourceFilter: "" },
    { search: "", filter: "all", sourceFilter: "s" },
    "priority", "focus", "center",
  ]);
});
