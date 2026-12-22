const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

const { ChangeConfirmation } = loadComponentTs("changes/ChangeConfirmation.tsx", {
  react: { useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui/Dialog": { ConfirmDialog: "dialog" },
});

for (const [action, label, pending, detail] of [
  ["delete", "Delete draft", "Deleting…", /Drafts with approval or ticket history are retained for audit/],
  ["approved", "Record approval", "Approving…", /cannot be changed/],
  ["rejected", "Record rejection", "Rejecting…", /also rejects the change/],
]) {
  test(action + " identifies the target and restores focus only after a successful retry", async () => {
    const heading = {};
    const closed = [];
    let request = Promise.withResolvers();
    const { props } = ChangeConfirmation({
      action,
      change: { id: "abc12345-long", title: "Upgrade gateway" },
      approver: "Lee Garcia",
      successFocusRef: { current: heading },
      conflict: true,
      onClose: refresh => closed.push(refresh),
      onConfirm: () => request.promise,
    });
    const markup = renderToStaticMarkup(props.description);
    assert.match(markup, /ABC12345/);
    assert.match(markup, /Upgrade gateway/);
    assert.match(markup, detail);
    assert.equal(markup.includes("Lee Garcia"), action !== "delete");
    assert.equal(props.confirmLabel, label);
    assert.equal(props.pendingLabel, pending);
    assert.equal(props.destructive, action !== "approved");
    assert.match(props.failureMessage, action === "delete" ? /untouched drafts/ : /no longer available/);

    props.onOpenChange(false);
    assert.deepEqual(closed.splice(0), [true]);
    const attempt = props.onConfirm();
    request.reject(new Error("conflict"));
    await assert.rejects(attempt, /conflict/);
    assert.deepEqual(closed, []);
    assert.equal(props.returnFocusRef.current, null);
    request = Promise.withResolvers();
    const retry = props.onConfirm();
    assert.deepEqual(closed, []);
    request.resolve();
    await retry;
    assert.deepEqual(closed, [false]);
    assert.equal(props.returnFocusRef.current, heading);
  });
}
