const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { ServiceTabs, ServicePanel } = loadComponentTs("services/ServiceTabs.tsx", {
  react: { useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/lib/utils": { cn: require("clsx").clsx },
});

const views = ["catalog", "requests"];

test("only the selected service tab is in the tab order and both control a labelled panel", () => {
  for (const activeView of views) {
    const selected = [];
    const list = ServiceTabs({ activeView, onSelect: view => selected.push(view), services: 0, requests: 12345678 });
    const buttons = descendants(list, "button");
    assert.equal(list.props.role, "tablist");
    assert.deepEqual(descendants(list, "span").map(span => span.props.children), ["0", "12,345,678"]);
    for (const [index, view] of views.entries()) {
      const tab = buttons[index].props;
      const panel = ServicePanel({ activeView, view, children: view }).props;
      const active = view === activeView;
      assert.equal(tab.role, "tab");
      assert.equal(tab["aria-selected"], active);
      assert.equal(tab.tabIndex, active ? 0 : -1);
      assert.equal(tab["aria-controls"], panel.id);
      assert.equal(panel.role, "tabpanel");
      assert.equal(panel["aria-labelledby"], tab.id);
      assert.equal(panel.hidden, !active);
      assert.equal(panel.children, active && view);
      tab.onClick();
    }
    assert.deepEqual(selected, views);
  }
});

test("service tabs move focus and selection together and leave modified and unrelated keys alone", () => {
  for (const [index, activeView] of views.entries()) {
    for (const [key, target] of [
      ["Home", 0], ["End", 1], ["ArrowLeft", 1 - index], ["ArrowRight", 1 - index],
      ["ArrowUp", null], ["ArrowDown", null], ["Tab", null], ["Escape", null],
    ]) {
      for (const modifier of [null, "altKey", "ctrlKey", "metaKey", "shiftKey"]) {
        const events = [];
        const list = ServiceTabs({ activeView, onSelect: view => events.push(view), services: 1, requests: 2 });
        const tabs = descendants(list, "button");
        tabs.forEach(({ props }, i) => { props.ref.current = { focus: () => events.push(i) }; });
        tabs[index].props.onKeyDown({
          key,
          ...(modifier && { [modifier]: true }),
          preventDefault: () => events.push("prevent"),
        });
        assert.deepEqual(events, target === null || modifier ? [] : ["prevent", views[target], target]);
      }
    }
  }
});
