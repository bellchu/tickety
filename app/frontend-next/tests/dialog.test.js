const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function loadDialog(useState = initial => [initial, () => {}]) {
  return loadComponentTs("ui/Dialog.tsx", {
    react: {
      useState,
      useCallback: callback => callback,
      useId: () => "dialog-id",
      useRef: current => ({ current }),
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": require("lucide-react"),
    "./Button": { Button: "button", IconButton: "icon-button" },
    "@/lib/utils": { cn: require("clsx").clsx },
  });
}

const { Dialog, ConfirmDialog } = loadDialog();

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
      assert.equal(dialog.props.closedby, dismissible ? "closerequest" : "none");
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
    const open = ConfirmDialog({ open: true, pending, onOpenChange: value => changes.push(value) });
    const confirmation = open.type(open.props);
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

test("async confirmation blocks immediate dismissal until resolution and reports rejection", async () => {
  for (const fails of [false, true]) {
    let state;
    const { Dialog, ConfirmDialog } = loadDialog(initial => [state ?? initial, next => { state = next; }]);
    const request = Promise.withResolvers();
    let calls = 0;
    const changes = [];
    const open = ConfirmDialog({
      open: true,
      onOpenChange: next => changes.push(next),
      onConfirm: () => { calls++; return request.promise; },
    });
    function render() {
      const dialog = Dialog(open.type(open.props).props);
      const [cancel, confirm] = descendants(dialog, "button");
      return { dialog, cancel, confirm };
    }
    const initial = render();
    const completion = initial.confirm.props.onClick();
    initial.dialog.props.onCancel({ preventDefault() {} });
    initial.cancel.props.onClick();
    initial.confirm.props.onClick();
    assert.equal(calls, 1);
    assert.deepEqual(changes, []);
    const busy = render();
    busy.dialog.props.onCancel({ preventDefault() {} });
    busy.cancel.props.onClick();
    await busy.confirm.props.onClick();
    assert.equal(calls, 1);
    assert.equal(busy.confirm.props.pending, true);
    assert.deepEqual(changes, []);
    if (fails) request.reject(new Error("sensitive response"));
    else request.resolve();
    await completion;
    const result = render();
    assert.equal(result.confirm.props.pending, false);
    const alerts = descendants(result.dialog, "span").filter(element => element.props.role === "alert");
    assert.equal(alerts.length, Number(fails));
    if (fails) assert.doesNotMatch(alerts[0].props.children, /sensitive response/);
    result.cancel.props.onClick();
    assert.deepEqual(changes, [false]);
  }
});

test("confirmations can name the pending action while preserving existing defaults", () => {
  for (const [destructive, pendingLabel, expected] of [
    [true, "Retiring…", "Retiring…"],
    [true, undefined, "Removing…"],
    [false, undefined, "Saving…"],
  ]) {
    const open = ConfirmDialog({ open: true, pending: true, destructive, pendingLabel });
    const dialog = Dialog(open.type(open.props).props);
    const [, confirm] = descendants(dialog, "button");
    assert.equal(confirm.props.pending, true);
    assert.equal(confirm.props.pendingLabel, expected);
  }
});

test("confirmation can return focus to a stable element when its trigger is removed", () => {
  for (const redirect of [false, true]) {
    const actions = [];
    const returnFocusRef = { current: null };
    const open = ConfirmDialog({ open: true, returnFocusRef });
    const dialog = Dialog(open.type(open.props).props);
    const release = dialog.props.ref({
      showModal() {},
      close() { actions.push("close"); },
    });
    if (redirect) returnFocusRef.current = { focus: () => actions.push("focus") };
    release();
    assert.deepEqual(actions, redirect ? ["close", "focus"] : ["close"]);
  }
});

test("failed confirmation recovers lost focus on Cancel without stealing an existing focus", () => {
  const { ConfirmDialog } = loadDialog(() => ["failed", () => {}]);
  const open = ConfirmDialog({ open: true });
  const dialog = open.type(open.props);
  const actions = [];
  dialog.props.initialFocusRef.current = { focus: () => actions.push("cancel") };
  const alert = descendants(dialog.props.description, "span")[0];
  const node = { ownerDocument: { body: {}, activeElement: {} } };
  alert.props.ref(node);
  assert.deepEqual(actions, []);
  node.ownerDocument.activeElement = node.ownerDocument.body;
  alert.props.ref(null);
  alert.props.ref(node);
  assert.deepEqual(actions, ["cancel"]);
});
