const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const models = Array.from({ length: 8 }, (_, i) => ({ id: `model-${i}`, label: `Assistant ${i}` }));

function picker(value = models[4].id) {
  const changes = [];
  const state = [];
  let cursor;
  let focuses = 0;
  const trigger = { current: { focus: () => focuses++ } };
  const { SearchableSelect } = loadComponentTs("ui/SearchableSelect.tsx", {
    react: {
      useId: () => "models",
      useRef: () => trigger,
      useState(initial) {
        const index = cursor++;
        state[index] ??= initial;
        return [state[index], next => { state[index] = next; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": require("lucide-react"),
    "@/lib/model-options": loadPureTs("model-options.ts"),
    "@/lib/utils": { cn: require("clsx").clsx },
  });
  function render(options = models, disabled = false) {
    cursor = 0;
    const tree = SearchableSelect({ id: "model", value, options, disabled, onChange: id => changes.push(id) });
    const button = descendants(tree, "button")[0]?.props;
    const input = descendants(tree, "input")[0]?.props;
    const list = descendants(tree, "ul")[0]?.props;
    const items = descendants(tree, "li").map(node => node.props);
    const active = items.find(item => item.id === input?.["aria-activedescendant"]);
    return { tree, button, input, list, items, active };
  }
  return { render, changes, focuses: () => focuses };
}

function press(control, key, isComposing = false) {
  let prevented = false;
  control.onKeyDown({ key, nativeEvent: { isComposing }, preventDefault() { prevented = true; } });
  return prevented;
}

test("leaving the picker closes it without changing the model or stealing focus", () => {
  const { render, changes, focuses } = picker();
  render().button.onClick();
  const { tree, button, input, list } = render();
  assert.equal(button.tabIndex, -1);
  assert.equal(list.tabIndex, -1);
  assert.equal(input.autoFocus, true);
  assert.equal(input["aria-controls"], list.id);
  assert.equal(press(input, "Tab"), false);
  const currentTarget = { contains: target => target === input };
  tree.props.onBlur({ currentTarget, relatedTarget: input });
  assert.ok(render().input);
  input.onChange({ target: { value: "unsaved" } });
  tree.props.onBlur({ currentTarget, relatedTarget: null });
  assert.equal(render().button["aria-expanded"], false);
  assert.equal(render().button.tabIndex, 0);
  assert.equal(focuses(), 0);
  assert.deepEqual(changes, []);
  render().button.onClick();
  assert.equal(render().input.value, "");
});

test("arrow navigation stays within each catalog and Enter selects the active descendant", () => {
  for (let count = 1; count <= models.length; count++) {
    const options = models.slice(0, count);
    for (let selected = 0; selected < count; selected++) {
      const { render, changes, focuses } = picker(options[selected].id);
      const menu = () => render(options);
      assert.equal(press(menu().button, "ArrowDown"), true);
      assert.equal(menu().active["aria-selected"], true);
      let expected = selected;
      for (const key of ["ArrowDown", "ArrowUp", "ArrowDown"]) {
        for (let step = 0; step <= count; step++) {
          press(menu().input, key);
          expected = Math.max(0, Math.min(count - 1, expected + (key === "ArrowUp" ? -1 : 1)));
          const { items, active } = menu();
          assert.ok(active);
          assert.equal(items.indexOf(active), expected);
          assert.equal(active["aria-selected"], expected === selected);
        }
      }
      press(menu().input, "Enter");
      assert.deepEqual(changes, [options[expected].id]);
      assert.equal(focuses(), 1);
      assert.equal(menu().input, undefined);
    }
  }
});

test("a custom ID is a single option with the same keyboard and pointer behavior", () => {
  for (const action of ["Escape", "Enter", "click"]) {
    const { render, changes, focuses } = picker();
    render().button.onClick();
    render().input.onChange({ target: { value: "  private/model  " } });
    const { items, active, input, tree } = render();
    assert.equal(items.length, 1);
    assert.equal(active, items[0]);
    assert.equal(descendants(tree, "button").length, 1);
    assert.equal(press(input, "Enter", true), false);
    assert.equal(press(input, "Escape", true), false);
    assert.deepEqual(changes, []);
    if (action === "click") active.onClick();
    else press(input, action);
    assert.deepEqual(changes, action === "Escape" ? [] : ["private/model"]);
    assert.equal(render().button["aria-expanded"], false);
    assert.equal(focuses(), 1);
  }
});

test("filtering resets the cursor and catalog changes keep it in bounds", () => {
  const { render, changes } = picker();
  render().button.onClick();
  const smaller = render(models.slice(0, 2));
  assert.equal(smaller.active, smaller.items[1]);
  smaller.input.onChange({ target: { value: "assistant 6" } });
  const result = render();
  assert.equal(result.active, result.items[0]);
  press(result.input, "Enter");
  assert.deepEqual(changes, ["model-6"]);
  assert.equal(render([], true).input.disabled, true);
  assert.equal(render([]).input.id, render().button.id);
});
