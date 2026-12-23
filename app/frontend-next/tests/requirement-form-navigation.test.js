const test = require("node:test");
const assert = require("node:assert/strict");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function harness() {
  const state = [];
  const events = [];
  let cursor = 0;
  const control = name => ({
    isConnected: true,
    disabled: false,
    focus: () => events.push(name),
    scrollIntoView: ({ block }) => events.push(block),
  });
  const heading = control("heading");
  const fallback = control("new");
  const opener = control("opener");
  const { useRequirementFormNavigation, RequirementForm } = loadComponentTs("requirements/RequirementForm.tsx", {
    react: {
      useId: () => "title",
      useRef: initial => state[cursor++] ??= { current: initial },
      useState: initial => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], value => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "./fields": { panelStyle: "panel" },
  });
  function NavigationHarness({ visible, unsaved, busy }) {
    cursor = 0;
    const navigation = useRequirementFormNavigation(unsaved, busy, () => events.push("clear"));
    navigation.newButtonRef(fallback);
    if (visible) navigation.titleRef(heading);
    return navigation;
  }
  const render = (visible, unsaved = false, busy = false) => NavigationHarness({ visible, unsaved, busy });
  return { events, opener, render, RequirementForm };
}

test("only accepted editor changes focus the title, never ordinary edits or a restored form", () => {
  for (const busy of [false, true]) {
    for (const dirty of [false, true]) {
      for (const accept of [false, true]) {
        const { events, opener, render } = harness();
        const first = render(true, dirty, busy);
        first.switchEditor(() => events.push("open"), opener);
        const next = render(true, dirty, busy);
        assert.equal(next.confirming, dirty && !busy);
        if (next.confirming) {
          assert.deepEqual(events, []);
          if (accept) next.discard();
          else next.keepEditing();
        }
        render(true);
        render(true, true);
        assert.deepEqual(events, busy ? [] : dirty && !accept ? ["heading", "start"] : ["clear", "open", "heading", "start"]);
      }
    }
  }
});

test("Cancel returns to the original action after discard, with a fallback if the action disappeared", () => {
  for (const condition of ["connected", "removed", "disabled", "restored"]) {
    const { events, opener, render } = harness();
    if (condition !== "restored") render(false).switchEditor(() => {}, opener);
    const editor = render(true, true);
    events.length = 0;
    editor.cancelEditor(() => events.push("close"));
    const prompt = render(true, true);
    assert.deepEqual(events, []);
    prompt.keepEditing();
    const kept = render(true, true);
    assert.deepEqual(events, ["heading", "start"]);
    events.length = 0;
    kept.cancelEditor(() => events.push("close"));
    opener.isConnected = condition !== "removed";
    opener.disabled = condition === "disabled";
    render(true, true).discard();
    render(false);
    render(false);
    assert.deepEqual(events, ["clear", "close", condition === "connected" ? "opener" : "new", "center"]);
  }
});

test("draft and sign-off forms share a named focus destination and a disabled saving boundary", () => {
  const { RequirementForm, render, events } = harness();
  const { titleRef } = render(false);
  for (const saving of [true, false]) {
    const form = RequirementForm({ title: "Gather a requirement", titleRef, saving, onSubmit: () => events.push("submit") });
    const title = descendants(form, "h2")[0].props;
    assert.equal(title.id, form.props["aria-labelledby"]);
    assert.equal(title.tabIndex, -1);
    assert.equal(title.ref, titleRef);
    assert.equal(form.props["aria-busy"], saving);
    assert.equal(descendants(form, "fieldset")[0].props.disabled, saving);
    form.props.onSubmit({ preventDefault: () => events.push("prevent") });
  }
  assert.deepEqual(events, ["prevent", "prevent", "submit"]);
});
