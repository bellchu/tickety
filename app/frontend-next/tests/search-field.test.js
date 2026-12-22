const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const queue = loadPureTs("ticket-queue.ts");
const { SearchField } = loadComponentTs("ui/SearchField.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  react: { useId: () => "limit", useRef: () => ({ current: null }) },
  "lucide-react": { Search: "search-icon", X: "clear-icon" },
  "@/components/ui/Button": { IconButton: "button" },
});

test("ticket search keeps Unicode input intact and associates only actual limit errors", () => {
  for (const symbol of ["a", "📨", "状"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const value = symbol.repeat(length);
      const { tooLong } = queue.ticketSearch(value);
      const field = SearchField({ value, error: tooLong ? queue.TICKET_SEARCH_ERROR : undefined, label: "Search current inbox" });
      const input = descendants(field, "input")[0].props;
      assert.equal(input.type, "search");
      assert.equal(input["aria-label"], "Search current inbox");
      assert.equal(input.value, value);
      assert.equal(input["aria-invalid"], length > 200);
      const errors = descendants(field, "p");
      assert.equal(errors.length, Number(length > 200));
      assert.equal(input["aria-describedby"], errors[0]?.props.id);
      assert.match(input.className, /\binput-search\b/);
      assert.equal(descendants(field, "button").length, Number(length > 0));
    }
  }
});

test("clearing returns keyboard focus to the field without submitting its form", () => {
  const events = [];
  const field = SearchField({ value: "app", clearLabel: "Clear AI task search", onChange: value => events.push(value) });
  const input = descendants(field, "input")[0].props;
  input.ref.current = { focus: () => events.push("focus") };
  const button = descendants(field, "button")[0].props;
  assert.equal(button.type, "button");
  assert.equal(button["aria-label"], "Clear AI task search");
  input.onChange({ target: { value: "apps" } });
  button.onClick();
  assert.deepEqual(events, ["apps", "", "focus"]);
});

test("the visible provider label, dialog focus and clear action share one input", () => {
  const events = [];
  const inputRef = { current: { focus: () => events.push("focus") } };
  const field = SearchField({
    label: "Provider agents", showLabel: true, inputRef, value: "abc",
    clearLabel: "Clear provider search", onChange: value => events.push(value),
  });
  const input = descendants(field, "input")[0].props;
  const label = descendants(field, "label")[0].props;
  assert.equal(label.htmlFor, input.id);
  assert.equal(label.children, "Provider agents");
  assert.equal(input.ref, inputRef);
  assert.equal(input["aria-label"], undefined);
  descendants(field, "button")[0].props.onClick();
  assert.deepEqual(events, ["", "focus"]);
});
