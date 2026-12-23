const assert = require("node:assert/strict");
const test = require("node:test");
const { onlineManager } = require("@tanstack/react-query");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const entry = { ticketId: "T2", description: "Confirmed access", minutes: 2 };
const { TimeEntryActions } = loadComponentTs("time/TimeEntryActions.tsx", {
  react: {
    useId: () => "connection",
    useSyncExternalStore(subscribe, read) {
      assert.equal(subscribe, onlineManager.subscribe);
      return read();
    },
  },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@tanstack/react-query": { onlineManager },
  "lucide-react": { WifiOff: "svg" },
  "@/components/ui": { Button: "button" },
});

function render(draft, pending, onSubmit) {
  const tree = TimeEntryActions({ entry: draft, pending, onSubmit });
  const [cancel, record] = descendants(tree, "button").map(button => button.props);
  const [status] = descendants(tree, "p");
  assert.equal(status.props.role, "status");
  return { cancel, record, status: status.props };
}

test("an offline draft stays editable and only an explicit online submission records time", t => {
  const initial = onlineManager.isOnline();
  t.after(() => onlineManager.setOnline(initial));
  for (const draft of [entry, null]) {
    for (const pending of [true, false]) {
      for (const atRender of [true, false]) {
        for (const atClick of [true, false]) {
          const sent = [];
          onlineManager.setOnline(atRender);
          const { cancel, record, status } = render(draft, pending, input => sent.push(input));
          assert.equal(cancel.disabled, pending);
          assert.equal(record.disabled, !draft);
          assert.equal(Boolean(record["aria-disabled"]), !draft || pending || !atRender);
          assert.equal(record.pending, pending);
          assert.equal(record["aria-describedby"], atRender ? undefined : status.id);
          if (!atRender) {
            assert.match(status.children.props.children[1], pending ? /Waiting for confirmation/ : /Reconnect to record time/);
          }
          onlineManager.setOnline(atClick);
          record.onClick();
          onlineManager.setOnline(true);
          assert.deepEqual(sent, draft && !pending && atRender && atClick ? [entry] : []);
          if (!pending && draft) {
            render(draft, false, input => sent.push(input)).record.onClick();
            assert.equal(sent.length, atRender && atClick ? 2 : 1);
          }
        }
      }
    }
  }
});
