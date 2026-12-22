const assert = require("node:assert/strict");
const test = require("node:test");
const { QueryClient, MutationObserver } = require("@tanstack/react-query");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { api, APIError } = loadPureTs("api.ts", { "@tanstack/react-query": { QueryClient } });
const key = ["notif-config"];
const rows = [
  { id: 1, event: "sla_breach", label: "SLA breach", enabled: true, channels: "in_app,email" },
  { id: 2, event: "new_ticket", label: "New ticket", enabled: false, channels: "webhook" },
];

test("a notification switch writes only the Boolean to the encoded event path", async t => {
  const calls = [];
  t.mock.method(global, "fetch", async (path, options) => {
    calls.push([path, options.method, JSON.parse(options.body)]);
    return Response.json(rows[0]);
  });
  for (const enabled of [true, false]) {
    await api.updateNotificationConfig("event #1?", enabled);
    assert.deepEqual(calls.at(-1), ["/api/config/notifications/event%20%231%3F", "PATCH", { enabled }]);
  }
});

function fixture() {
  const client = new QueryClient();
  client.setQueryData(key, rows);
  const requests = [];
  const results = [];
  const { NotificationRow } = loadComponentTs("settings/NotificationSettings.tsx", {
    react: { useId: () => "description" },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/components/ui": {},
    "@/lib/utils": { cn: (...args) => args.join(" ") },
    "@/lib/api": { APIError, api: {
      updateNotificationConfig(event, enabled) {
        const request = Promise.withResolvers();
        requests.push({ event, enabled, ...request });
        return request.promise;
      },
    } },
    "@tanstack/react-query": {
      useQueryClient: () => client,
      useMutationState: ({ filters, select }) => client.getMutationCache().findAll(filters).map(select),
      useMutation: options => ({
        mutate: value => results.push(new MutationObserver(client, options).mutate(value).catch(error => error)),
      }),
    },
  });
  function row(index) {
    const tree = NotificationRow({ item: client.getQueryData(key)[index] });
    return {
      toggle: descendants(tree, "button")[0].props,
      failed: descendants(tree, "p").some(node => node.props.role === "alert"),
    };
  }
  return { client, requests, results, row };
}

test("concurrent notification writes in either order preserve unrelated rows and ignore duplicate activation", async () => {
  for (const order of [[0, 1], [1, 0]]) {
    for (const failures of [[], [0], [1], [0, 1]]) {
      const { row, requests, results, client } = fixture();
      const expected = [...rows];
      for (const index of [0, 1]) {
        const { toggle } = row(index);
        assert.equal(toggle["aria-disabled"], undefined);
        assert.equal(toggle["aria-label"], rows[index].label + " notifications");
        toggle.onClick();
        toggle.onClick();
        row(index).toggle.onClick();
        assert.equal(row(index).toggle["aria-busy"], true);
        assert.equal(row(index).toggle["aria-checked"], rows[index].enabled);
      }
      await Promise.resolve();
      assert.equal(requests.length, 2);
      for (const index of order) {
        const request = requests[index];
        assert.equal(request.event, rows[index].event);
        assert.equal(request.enabled, !rows[index].enabled);
        if (failures.includes(index)) {
          request.reject(new APIError("Unavailable", 503));
        } else {
          expected[index] = { ...rows[index], enabled: request.enabled, channels: "email" };
          request.resolve(expected[index]);
        }
        await results[index];
        assert.deepEqual(client.getQueryData(key), expected);
        assert.equal(row(index).failed, failures.includes(index));
        assert.equal(row(index).toggle["aria-busy"], undefined);
      }
      client.clear();
    }
  }
});

test("late notification responses cannot restore a cleared session or clobber newer results with a stale read", async () => {
  for (const logout of [true, false]) {
    const { row, requests, results, client } = fixture();
    const stale = Promise.withResolvers();
    const read = client.fetchQuery({ queryKey: key, queryFn: () => stale.promise }).catch(error => error);
    row(0).toggle.onClick();
    await Promise.resolve();
    if (logout) client.clear();
    const updated = { ...rows[0], enabled: false };
    requests[0].resolve(updated);
    await results[0];
    stale.resolve(rows);
    await read;
    assert.deepEqual(client.getQueryData(key), logout ? undefined : [updated, rows[1]]);
    client.clear();
  }
});
