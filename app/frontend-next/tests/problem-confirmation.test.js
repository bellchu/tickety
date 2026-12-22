const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

const { ProblemConfirmation } = loadComponentTs("problems/ProblemConfirmation.tsx", {
  react: { useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui/Dialog": { ConfirmDialog: "dialog" },
});

const problem = { id: "d12bc775-8a25-41fd-a92e-dd79b900872b", title: "VPN issues" };

for (const action of [
  { action: "delete" },
  { action: "unlink", ticket: { id: "INC-1", subject: "VPN drops" } },
  { action: "unlink", ticket: { id: "INC-2", subject: "VPN drops" } },
]) {
  const target = action.ticket ?? problem;
  test(`problem confirmation identifies ${target.id} and waits for successful completion`, async () => {
    const events = [];
    const heading = {};
    let request = Promise.withResolvers();
    const { props } = ProblemConfirmation({
      ...action,
      problem,
      successFocusRef: { current: heading },
      onConfirm: id => {
        events.push(id);
        return request.promise;
      },
      onClose: () => events.push("close"),
    });
    const description = renderToStaticMarkup(props.description);
    assert.match(description, /VPN issues/);
    assert.match(description, /D12BC775/);
    assert.equal(props.destructive, true);
    if (action.ticket) {
      assert.ok(description.includes(target.id));
      assert.ok(description.includes(target.subject));
      assert.match(description, /ticket itself will stay unchanged/);
      assert.equal(props.confirmLabel, "Unlink ticket");
      assert.equal(props.pendingLabel, "Unlinking…");
    } else {
      assert.match(description, /permanently deletes the problem and its links/);
      assert.match(description, /All tickets are kept/);
      assert.equal(props.confirmLabel, "Delete problem");
      assert.equal(props.pendingLabel, "Deleting…");
    }

    const attempt = props.onConfirm();
    assert.deepEqual(events, [target.id]);
    request.reject(new Error("conflict"));
    await assert.rejects(attempt, /conflict/);
    assert.deepEqual(events, [target.id]);

    request = Promise.withResolvers();
    assert.equal(props.returnFocusRef.current, null);
    const retry = props.onConfirm();
    assert.deepEqual(events, [target.id, target.id]);
    request.resolve();
    await retry;
    assert.equal(props.returnFocusRef.current, heading);
    assert.deepEqual(events, [target.id, target.id, "close"]);
  });
}
