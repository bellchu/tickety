const assert = require("node:assert/strict");
const test = require("node:test");
const { onlineManager } = require("@tanstack/react-query");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const entry = { ticketId: "T2", description: "Confirmed access", minutes: 2 };
const survey = { ticketId: "T2", templateId: 1 };
const connection = loadPureTs("connection.ts", {
  react: {
    useSyncExternalStore(subscribe, read) {
      assert.equal(subscribe, onlineManager.subscribe);
      return read();
    },
  },
  "@tanstack/react-query": { onlineManager },
});
const { OnlineSubmitActions } = loadComponentTs("ui/OnlineSubmitActions.tsx", {
  react: { useId: () => "connection" },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/lib/connection": connection,
  "lucide-react": { WifiOff: "svg" },
  "./Button": { Button: "button" },
});

function render(draft, pending, onSubmit) {
  const tree = OnlineSubmitActions({
    value: draft, pending, onSubmit, label: "Submit", pendingLabel: "Submitting…", offlineMessage: "Reconnect to submit.",
  });
  const [cancel, submit] = descendants(tree, "button").map(button => button.props);
  const [status] = descendants(tree, "p");
  assert.equal(status.props.role, "status");
  return { cancel, submit, status: status.props };
}

test("time entries and surveys stay editable offline and require a fresh online submission", t => {
  const initial = onlineManager.isOnline();
  t.after(() => onlineManager.setOnline(initial));
  for (const draft of [entry, survey, null]) {
    for (const pending of [true, false]) {
      for (const atRender of [true, false]) {
        for (const atClick of [true, false]) {
          const sent = [];
          onlineManager.setOnline(atRender);
          const { cancel, submit, status } = render(draft, pending, input => sent.push(input));
          assert.equal(cancel.disabled, pending);
          assert.equal(submit.disabled, !draft);
          assert.equal(Boolean(submit["aria-disabled"]), !draft || pending || !atRender);
          assert.equal(submit.pending, pending);
          assert.equal(submit["aria-describedby"], atRender ? undefined : status.id);
          if (!atRender) {
            assert.match(status.children.props.children[1], pending ? /Waiting for confirmation/ : /Reconnect to submit/);
          }
          onlineManager.setOnline(atClick);
          submit.onClick();
          onlineManager.setOnline(true);
          assert.deepEqual(sent, draft && !pending && atRender && atClick ? [draft] : []);
          if (!pending && draft) {
            render(draft, false, input => sent.push(input)).submit.onClick();
            assert.equal(sent.length, atRender && atClick ? 2 : 1);
          }
        }
      }
    }
  }
});
