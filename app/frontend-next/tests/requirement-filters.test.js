const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { allEvidence, EvidenceFilters, allRequirements, RequirementFilters, focusFilter } = loadComponentTs("requirements/RequirementFilters.tsx", {
  react: { useId: () => "search-help", useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui": { Button: "button" },
  "./fields": { Field: "label", kinds: { document: "Business document", email: "Email", sop: "SOP", transcript: "Meeting transcript" }, inputStyle: "control", controlScrollMargins: "margins" },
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

function evidence(value, count, total) {
  const events = [];
  const tree = EvidenceFilters({ value, count, total, unexplored: 1, searchRef: { current: null }, onChange: update => events.push(update) });
  const search = descendants(tree, "input")[0].props;
  const selects = descendants(tree, "select").map(node => node.props);
  const status = descendants(tree, "p").find(node => node.props.role === "status");
  const buttons = descendants(tree, "button");
  return { events, search, selects, status, buttons };
}

test("every active evidence filter combination can reset to title search with or without matches", () => {
  for (const search of ["", " supplier ", "   ", "引継ぎ"]) {
    for (const kind of ["", "email", "sop", "transcript", "document"]) {
      for (const review of ["all", "background", "unreviewed", "linked", "unlinked"]) {
        const value = { search, kind, review };
        const active = Boolean(search || kind || review !== "all");
        for (const count of active ? [0, 1, 4] : [4]) {
          const form = evidence(value, count, 4);
          assert.equal(form.buttons.length, active ? 1 : 0);
          assert.equal(form.status.props["aria-atomic"], "true");
          assert.match(renderToStaticMarkup(form.status), new RegExp(count + " of 4"));
          if (!active) continue;
          form.search.ref.current = { focus: () => form.events.push("focus"), scrollIntoView: ({ block }) => form.events.push(block) };
          assert.equal(form.buttons[0].props.children, "Show all evidence");
          form.buttons[0].props.onClick();
          assert.deepEqual(form.events, [{ search: "", kind: "", review: "all" }, "focus", "center"]);
        }
      }
    }
  }
});

test("the evidence filters update one field at a time and distinguish one source from many", () => {
  const value = { search: "Supplier", kind: "email", review: "unlinked" };
  const { search, selects, events, status } = evidence(value, 1, 1);
  assert.match(renderToStaticMarkup(status), /1 of 1<\/strong> source</);
  assert.equal(search.type, "search");
  [search, ...selects].forEach((field, index) => field.onChange({ target: { value: ["", "sop", "linked"][index] } }));
  assert.deepEqual(events, [{ ...value, search: "" }, { ...value, kind: "sop" }, { ...value, review: "linked" }]);
  assert.deepEqual(allEvidence, { search: "", kind: "", review: "all" });
});
