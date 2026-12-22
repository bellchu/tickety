const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

function render(action, email) {
  const events = [];
  const write = Promise.withResolvers();
  const refresh = Promise.withResolvers();
  const user = { id: "account-3", name: "Sam Lee", role: "admin", email };
  const rosterRef = { current: {} };
  const record = method => (...args) => {
    events.push([method, ...args]);
    return write.promise;
  };
  const { AgentAccessDialog } = loadComponentTs("admin/AgentAccessDialog.tsx", {
    react: { useRef: current => ({ current }) },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": {
      useQueryClient: () => ({
        invalidateQueries: ({ queryKey }) => {
          events.push(queryKey);
          return refresh.promise;
        },
      }),
      useMutation: ({ mutationFn, onSuccess }) => ({
        mutateAsync: () => mutationFn().then(onSuccess),
      }),
    },
    "@/components/ui": { ConfirmDialog: "confirmation" },
    "@/lib/api": { api: {
      deleteUser: record("deactivate"),
      updateUser: record("reactivate"),
      purgeUser: record("purge"),
    } },
  });
  const { props } = AgentAccessDialog({
    change: { action, user },
    rosterRef,
    onCancel: () => events.push("cancelled"),
    onSaved: message => events.push(message),
  });
  return { events, write, refresh, props, rosterRef };
}

for (const action of ["deactivate", "reactivate", "purge"]) {
  test(`${action} identifies the exact account, waits for refresh and focuses its roster only on success`, async () => {
    for (const email of ["sam@example.com", "sam@example.org", null]) {
      const { events, write, refresh, props, rosterRef } = render(action, email);
      const description = renderToStaticMarkup(props.description);
      assert.ok(description.includes("Sam Lee · admin"));
      assert.ok(description.includes(email || "account-3"));
      assert.equal(props.destructive, action !== "reactivate");
      assert.ok(props.confirmLabel.toLowerCase().includes(action));
      assert.deepEqual(events, []);
      const complete = props.onConfirm();
      assert.ok(complete instanceof Promise);
      const request = action === "reactivate" ? [action, "account-3", { is_active: true }] : [action, "account-3"];
      assert.deepEqual(events, [request]);
      write.resolve();
      await write.promise;
      await Promise.resolve();
      assert.deepEqual(events, [request, ["users"], ["leaderboard"]]);
      assert.equal(props.returnFocusRef.current, null);
      refresh.resolve();
      await complete;
      assert.equal(props.returnFocusRef.current, rosterRef.current);
      assert.ok(events.at(-1).includes(`Sam Lee (${email || "account-3"})`));
    }
  });

  test(`${action} allows cancellation without writing and propagates a refused action to the confirmation`, async () => {
    const cancelled = render(action, null);
    cancelled.props.onOpenChange(false);
    assert.deepEqual(cancelled.events, ["cancelled"]);
    const { events, write, props } = render(action, null);
    const complete = props.onConfirm();
    write.reject(new Error("Conflict"));
    await assert.rejects(complete, /Conflict/);
    assert.equal(events.length, 1);
    assert.equal(props.returnFocusRef.current, null);
  });
}
