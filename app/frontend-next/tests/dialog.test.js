const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { Dialog, ConfirmDialog } = loadComponentTs("ui/Dialog.tsx", {
  react: {
    useCallback: callback => callback,
    useId: () => "dialog-id",
    useRef: current => ({ current }),
  },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": require("lucide-react"),
  "./Button": { Button: "button", IconButton: "icon-button" },
  "@/lib/utils": { cn: require("clsx").clsx },
});

test("dialog mounts as a native modal and releases it when removed", () => {
  const actions = [];
  const props = {
    title: "Review",
    initialFocusRef: { current: { focus: () => actions.push("focus") } },
  };
  assert.equal(Dialog({ ...props, open: false }), null);
  const dialog = Dialog({ ...props, open: true });
  assert.equal(dialog.type, "dialog");
  assert.equal(dialog.props.role, "dialog");
  const release = dialog.props.ref({
    showModal: () => actions.push("open"),
    close: () => actions.push("close"),
  });
  assert.deepEqual(actions, ["open", "focus"]);
  release();
  assert.deepEqual(actions, ["open", "focus", "close"]);
});

test("Escape, backdrop and close controls respect each dismissal mode", () => {
  for (const dismissible of [false, true]) {
    for (const closeOnBackdrop of [false, true]) {
      const changes = [];
      const dialog = Dialog({
        open: true,
        title: "Review",
        dismissible,
        closeOnBackdrop,
        onOpenChange: open => changes.push(open),
      });
      const backdrop = {};
      const { onMouseDown, onCancel } = dialog.props;
      const press = { target: backdrop, currentTarget: backdrop, button: 0, preventDefault() {} };
      onMouseDown({ ...press, target: {} });
      onMouseDown({ ...press, button: 2 });
      assert.deepEqual(changes, []);
      onMouseDown(press);
      assert.deepEqual(changes, dismissible && closeOnBackdrop ? [false] : []);
      changes.length = 0;
      let prevented = false;
      onCancel({ preventDefault: () => { prevented = true; } });
      assert.equal(prevented, true);
      assert.deepEqual(changes, dismissible ? [false] : []);
      assert.equal(descendants(dialog, "icon-button").length, Number(dismissible));
    }
  }
});

test("confirmation prefers Cancel and blocks dismissal while saving", () => {
  for (const pending of [false, true]) {
    const changes = [];
    const confirmation = ConfirmDialog({ open: true, pending, onOpenChange: value => changes.push(value) });
    const dialog = Dialog(confirmation.props);
    const [cancel, confirm] = descendants(dialog, "button");
    assert.equal(dialog.props.role, "alertdialog");
    assert.equal(confirmation.props.initialFocusRef, cancel.props.ref);
    assert.equal(cancel.props.disabled, pending);
    assert.equal(confirm.props.pending, pending);
    cancel.props.onClick();
    assert.deepEqual(changes, pending ? [] : [false]);
  }
});
