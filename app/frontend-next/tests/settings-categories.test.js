const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");
const draft = loadPureTs("category-draft.ts");

test("new category names fit the ticket filter without splitting Unicode characters", () => {
  for (const letter of ["a", "数", "📨"]) {
    for (let length = 0; length <= 105; length++) {
      const input = "  " + letter.repeat(length) + "  ";
      assert.equal(draft.categoryNameError(input, []) === null, length > 0 && length <= 100);
    }
  }
  const existing = [{ name: "Billing" }];
  assert.match(draft.categoryNameError("  Billing ", existing), /already exists/);
  assert.equal(draft.categoryNameError("Billing issue", existing), null);
  assert.ok(draft.categoryNameError("NUL\0", []));
});

function render(categories) {
  const state = [];
  const writes = [];
  let index;
  const { CategorySettings } = loadComponentTs("settings/CategorySettings.tsx", {
    react: {
      useId: () => "category",
      useCallback: handler => handler,
      useRef: current => ({ current }),
      useState: initial => {
        const slot = index++;
        return [state[slot] ?? initial, value => { state[slot] = value; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": require("lucide-react"),
    "@tanstack/react-query": {
      useMutation: options => ({ mutateAsync: options.mutationFn }),
      useQuery: () => ({ data: categories }),
      useQueryClient: () => ({}),
    },
    "@/lib/category-draft": draft,
    "@/lib/query-keys": loadPureTs("query-keys.ts"),
    "@/lib/api": { APIError: Error, api: { deleteCategory: id => writes.push(id) } },
    "@/lib/utils": { cn: require("clsx").clsx },
    "@/components/ui": { Button: "button", IconButton: "icon", Dialog: "dialog", ConfirmDialog: "confirm" },
  });
  return {
    writes,
    tree() {
      index = 0;
      return CategorySettings();
    },
  };
}

test("each category removal requires confirmation and uses its own id only", async () => {
  const rows = [{ id: 8, name: "Accounts" }, { id: 5, name: "Billing" }];
  for (const [index, row] of rows.entries()) {
    const fixture = render(rows);
    const remove = descendants(fixture.tree(), "icon")[index].props;
    assert.equal(remove["aria-label"], "Remove category " + row.name);
    remove.onClick({ currentTarget: {} });
    const confirm = () => descendants(fixture.tree(), "confirm")[0].props;
    assert.equal(confirm().open, true);
    assert.equal(confirm().destructive, true);
    assert.equal(descendants(confirm().description, "strong")[0].props.children, row.name);
    confirm().onOpenChange(false);
    assert.equal(confirm().open, false);
    assert.deepEqual(fixture.writes, []);
    remove.onClick({ currentTarget: {} });
    await confirm().onConfirm();
    assert.deepEqual(fixture.writes, [row.id]);
  }
});

test("category colors expose distinct labels and values in one native group", () => {
  const fixture = render([{ id: 1, name: "Delivery" }]);
  descendants(fixture.tree(), "button")[0].props.onClick();
  const editor = fixture.tree().props.children.find(node => typeof node?.type === "function");
  const tree = editor.type(editor.props);
  const radios = descendants(tree, "input").map(input => input.props).filter(input => input.type === "radio");
  assert.equal(radios.length, 7);
  assert.equal(new Set(radios.map(radio => radio.name)).size, 1);
  assert.equal(new Set(radios.map(radio => radio["aria-label"])).size, 7);
  assert.equal(new Set(radios.map(radio => radio.value)).size, 7);
  assert.deepEqual(radios.filter(radio => radio.checked).map(radio => radio.value), ["slate"]);
});
