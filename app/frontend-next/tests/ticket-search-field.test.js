const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const queue = loadPureTs("ticket-queue.ts");
const { TicketSearchField } = loadComponentTs("ticket/TicketSearchField.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  react: { useId: () => "limit", useRef: () => ({ current: null }) },
  "lucide-react": { Search: "search-icon", X: "clear-icon" },
  "@/components/ui/Button": { IconButton: "button" },
  "@/lib/ticket-queue": queue,
});

test("ticket search keeps Unicode input intact and associates only actual limit errors", () => {
  for (const symbol of ["a", "📨", "状"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const value = symbol.repeat(length);
      const { tooLong } = queue.ticketSearch(value);
      const field = TicketSearchField({ value, tooLong, label: "Search current inbox" });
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
  const field = TicketSearchField({ value: "app", clearLabel: "Clear AI task search", onChange: value => events.push(value) });
  const input = descendants(field, "input")[0].props;
  input.ref.current = { focus: () => events.push("focus") };
  const button = descendants(field, "button")[0].props;
  assert.equal(button.type, "button");
  assert.equal(button["aria-label"], "Clear AI task search");
  input.onChange({ target: { value: "apps" } });
  button.onClick();
  assert.deepEqual(events, ["apps", "", "focus"]);
});
