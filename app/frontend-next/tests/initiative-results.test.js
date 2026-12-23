const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function render(query, filters = { input: "", search: "", offset: 0 }) {
  const events = [];
  const { InitiativeResults } = loadComponentTs("requirements/InitiativeResults.tsx", {
    react: { useRef: current => ({ current }) },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": "a",
    "lucide-react": { ArrowUpRight: "svg", FileText: "svg" },
    "@tanstack/react-query": {
      useQueryClient: () => ({ invalidateQueries: options => events.push(options) }),
      useQuery: options => {
        assert.deepEqual(options.queryKey, ["requirement-workspaces", filters.offset, filters.search]);
        return { ...query, refetch: () => events.push("retry") };
      },
    },
    "@/lib/api": { api: {} },
    "@/lib/requirement-errors": loadPureTs("requirement-errors.ts"),
    "@/lib/date-time": { formatLocalDateTime: String },
    "@/components/ui": { Button: "button" },
    "./fields": { panelStyle: "" },
    "./BoundedText": { RequirementInput: "input" },
  });
  const tree = InitiativeResults({ filters, onChange: next => events.push(next), initiativeURL: id => "/requirements?initiative=" + id });
  const status = descendants(tree, "p").find(item => item.props.role === "status");
  assert.equal(status.props.tabIndex, -1);
  assert.equal(status.props["aria-atomic"], true);
  status.props.ref.current = { focus: () => events.push("results"), scrollIntoView() {} };
  const button = label => descendants(tree, "button").find(item => item.props.children === label)?.props;
  return { tree, button, events, status: status.props.children };
}

function page(offset, total, limit) {
  return { data: { offset, total, limit, items: Array.from({ length: Math.min(limit, Math.max(0, total - offset)) }, (_, i) => ({ id: String(offset + i) })) } };
}

test("page controls cover every result exactly once using the API page size, including a partial last page", () => {
  for (const limit of [1, 7, 25]) {
    for (const total of [0, 1, limit, limit + 1, limit * 2, limit * 2 + 3]) {
      for (let offset = 0; offset < Math.max(1, total); offset += limit) {
        const filters = { input: "unsent", search: "approved", offset };
        const { tree, button, events, status } = render(page(offset, total, limit), filters);
        const end = Math.min(total, offset + limit);
        assert.equal(descendants(tree, "a").length, end - offset);
        assert.equal(status, total === 1 ? "1 initiative" : total ? `${offset + 1}–${end} of ${total} initiatives` : "0 initiatives");
        assert.deepEqual(events, []);
        if (total <= limit) {
          assert.equal(descendants(tree, "nav").length, 0);
          continue;
        }
        for (const [label, next] of [["Previous", offset - limit], ["Next", offset + limit]]) {
          assert.equal(button(label).disabled, next < 0 || next >= total);
          if (button(label).disabled) continue;
          button(label).onClick();
          assert.deepEqual(events.splice(0), ["results", { ...filters, offset: next }]);
        }
      }
    }
  }
});

test("editing preserves the active query, submitting trims it, and clearing restores focus to the input", () => {
  const filters = { input: "  𠮷  ", search: "approved", offset: 25 };
  const { tree, button, events } = render(page(25, 26, 25), filters);
  const [input] = descendants(tree, "input");
  assert.equal(input.props.maxLength, 200);
  input.props.onChange({ target: { value: "other" } });
  assert.deepEqual(events.shift(), { ...filters, input: "other" });
  descendants(tree, "form")[0].props.onSubmit({ preventDefault() {} });
  assert.deepEqual(events.splice(0), ["results", { input: filters.input, search: "𠮷", offset: 0 }]);
  descendants(tree, "label")[0].props.ref.current = { control: { focus: () => events.push("input"), scrollIntoView() {} } };
  button("Clear search").onClick();
  assert.deepEqual(events, ["input", { input: "", search: "", offset: 0 }]);
});

test("loading, retry and stale snapshots keep one status and never focus on render", () => {
  const failure = { isError: true, error: Object.assign(new Error("down"), { status: 503 }) };
  const failed = render(failure);
  assert.match(failed.status, /unavailable/);
  failed.button("Retry loading initiatives").onClick();
  assert.deepEqual(failed.events, ["results", "retry"]);
  const loading = render({ isPending: true, isFetching: true });
  assert.match(loading.status, /Loading/);
  assert.equal(loading.button("Retry loading initiatives"), undefined);
  const stale = render({ ...failure, ...page(0, 1, 25) });
  assert.equal(descendants(stale.tree, "a").length, 1);
  assert.match(stale.status, /previously loaded/i);
  assert.deepEqual(stale.events, []);
});

test("an emptied page offers a direct route back without inventing a result range", () => {
  const { button, events, status } = render(page(50, 8, 25), { input: "pilot", search: "pilot", offset: 50 });
  assert.match(status, /no longer/i);
  button("First page").onClick();
  assert.deepEqual(events.shift(), { queryKey: ["requirement-workspaces", 0, "pilot"], exact: true });
  assert.deepEqual(events, ["results", { input: "pilot", search: "pilot", offset: 0 }]);
});
