const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const queries = require("@tanstack/react-query");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

class APIError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function harness(sendEmail) {
  const client = new queries.QueryClient();
  const requests = [];
  const cache = client.getMutationCache();
  cache.subscribe(event => {
    if (event.type !== "added") return;
    const result = Promise.withResolvers();
    requests.push(result.promise);
    const unsubscribe = cache.subscribe(change => {
      if (change.type !== "updated" || change.mutation !== event.mutation) return;
      const { status, data, error } = change.mutation.state;
      if (status === "pending") return;
      unsubscribe();
      if (status === "success") result.resolve(data);
      else result.reject(error);
    });
  });
  const delivery = loadComponentTs("email/EmailDelivery.tsx", {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": { Send: "icon", WifiOff: "icon" },
    "@/lib/connection": loadPureTs("connection.ts", {
      react: { useSyncExternalStore: (_, read) => read() },
      "@tanstack/react-query": queries,
    }),
    "@/components/ui": { Alert: "alert", Button: "button" },
    "@/lib/api": { api: { sendEmail }, APIError },
    "@tanstack/react-query": queries,
  });
  function Composer({ onAccepted, capture }) {
    const state = delivery.useEmailDelivery(onAccepted);
    capture(state);
    return null;
  }
  function renderComposer(onAccepted) {
    let state;
    renderToStaticMarkup(React.createElement(queries.QueryClientProvider, { client },
      React.createElement(Composer, { onAccepted, capture: value => { state = value; } })
    ));
    return state;
  }
  return { EmailSendBar: delivery.EmailSendBar, renderComposer, client, requests };
}

const message = { audience: "agents", recipient_ids: ["agent-1"], subject: "Update", body: "Details" };

test("a send stays exclusive across repeated submissions and new observers until acceptance", async () => {
  const response = Promise.withResolvers();
  const submitted = [];
  const { renderComposer, client, requests } = harness(input => {
    submitted.push(input);
    return response.promise;
  });
  let cleared = 0;
  const composer = () => renderComposer(() => { cleared++; });
  const first = composer();
  let focused = 0;
  first.deliveryRef.current = { focus: () => { focused++; }, scrollIntoView: () => {} };
  first.send(message);
  for (let i = 0; i < 25; i++) {
    first.send(message);
    const other = composer();
    assert.equal(other.pending, true);
    other.send({ ...message, body: "Later" });
  }
  assert.equal(focused, 1);
  assert.equal(requests.length, 1);
  assert.equal(cleared, 0);
  response.resolve({ status: "accepted", recipient_count: 1 });
  assert.equal(await requests[0], 1);
  assert.equal(cleared, 1);
  assert.equal(composer().pending, false);
  assert.deepEqual(submitted, [message]);
  client.clear();
});

test("failures and unconfirmed responses never clear a draft or retry automatically", async () => {
  for (const result of [new APIError("Limit reached", 429), new Error("Offline"), null, {}, { status: "accepted", recipient_count: 0 }]) {
    let calls = 0;
    let cleared = 0;
    const { renderComposer, client, requests } = harness(async () => {
      calls++;
      if (calls === 1) {
        if (result instanceof Error) throw result;
        return result;
      }
      return { status: "accepted", recipient_count: 1 };
    });
    const composer = renderComposer(() => { cleared++; });
    composer.send(message);
    await assert.rejects(requests[0]);
    assert.equal(calls, 1);
    assert.equal(cleared, 0);
    composer.send(message);
    await requests[1];
    assert.equal(calls, 2);
    assert.equal(cleared, 1);
    client.clear();
  }
});

test("the send bar distinguishes rejection, unknown delivery and provider acceptance", () => {
  const { EmailSendBar, client } = harness();
  for (const [delivery, title] of [
    [{ error: new APIError("Limit reached", 429) }, "Email was not sent"],
    [{ error: new Error("Offline") }, "Send not confirmed"],
    [{ error: new APIError("Gateway error", 502) }, "Send not confirmed"],
    [{ error: new APIError("Request timeout", 408) }, "Send not confirmed"],
    [{ accepted: 1 }, "Email accepted by SendGrid"],
  ]) {
    const bar = EmailSendBar({ delivery: { ...delivery, online: true }, count: 1, enabled: false });
    const region = descendants(bar, "div").find(node => node.props.role === "group");
    const alert = descendants(region, "alert")[0];
    assert.equal(region.props["aria-label"], "Email delivery");
    assert.equal(region.props.tabIndex, -1);
    assert.equal(alert.props.title, title);
    assert.equal(descendants(bar, "button")[0].props.disabled, true);
    if (title === "Send not confirmed") assert.match(alert.props.children.join(""), /avoid duplicates/);
  }
  for (let count = 1; count <= 50; count++) {
    const bar = EmailSendBar({ delivery: { pending: true, online: true }, count, enabled: false });
    const pending = descendants(bar, "p")[0];
    assert.equal(pending.props.role, "status");
    assert.equal(pending.props.children[0], `Sending to ${count} ${count === 1 ? "recipient" : "recipients"}…`);
    assert.equal(descendants(bar, "button")[0].props.pending, true);
  }
  client.clear();
});

test("offline submissions never queue, even when the connection changes between render and submit", async t => {
  const initial = queries.onlineManager.isOnline();
  t.after(() => queries.onlineManager.setOnline(initial));
  for (const onlineAtRender of [true, false]) {
    for (const onlineAtSubmit of [true, false]) {
      const sent = [];
      const { EmailSendBar, client, renderComposer, requests } = harness(async input => {
        sent.push(input);
        return { status: "accepted", recipient_count: 1 };
      });
      queries.onlineManager.setOnline(onlineAtRender);
      const composer = renderComposer(() => {});
      const focus = [];
      const bar = EmailSendBar({ delivery: composer, count: 1, enabled: true });
      const region = descendants(bar, "div").find(node => node.props.role === "group");
      region.props.ref.current = {
        focus: () => focus.push("focus"),
        scrollIntoView: () => focus.push("scroll"),
      };
      queries.onlineManager.setOnline(onlineAtSubmit);
      composer.send(message);
      queries.onlineManager.setOnline(true);
      await client.resumePausedMutations();
      await Promise.all(requests);
      assert.equal(composer.online, onlineAtRender);
      assert.deepEqual(focus, onlineAtRender && onlineAtSubmit ? ["focus", "scroll"] : []);
      assert.deepEqual(sent, onlineAtRender && onlineAtSubmit ? [message] : []);
      assert.equal(requests.length, sent.length);
      if (!sent.length) {
        renderComposer(() => {}).send(message);
        await requests[0];
        assert.deepEqual(sent, [message]);
      }
      client.clear();
    }
  }
});
