const assert = require("node:assert/strict");
const test = require("node:test");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { timeReportKey, refreshTimeReports } = loadPureTs("time-entry.ts");

test("a save resets every page and summary for the saved ticket and all tickets only", async t => {
  const client = new QueryClient();
  t.after(() => client.clear());
  const keys = [];
  for (const id of ["", "T1", "T2", "T10"]) {
    for (const user of [undefined, "admin"]) {
      for (const suffix of [["summary", user, "UTC"], ["entries", user, 25, 0], ["entries", user, 25, 25]]) {
        const key = [...timeReportKey(id), ...suffix];
        client.setQueryData(key, "before");
        keys.push({ key, id });
      }
    }
  }
  await refreshTimeReports(client, "T1");
  for (const { key, id } of keys) {
    assert.equal(client.getQueryData(key), id === "" || id === "T1" ? undefined : "before");
  }
});

test("a pre-save response cannot overwrite the refresh, even when it was the first fetch", async t => {
  const client = new QueryClient();
  t.after(() => client.clear());
  const original = Promise.withResolvers();
  let requests = 0;
  const queryKey = [...timeReportKey("T1"), "entries"];
  const observer = new QueryObserver(client, { queryKey, queryFn: () => ++requests === 1 ? original.promise : "new" });
  t.after(observer.subscribe(() => {}));
  await refreshTimeReports(client, "T1");
  original.resolve("old");
  await original.promise;
  assert.equal(requests, 2);
  assert.equal(client.getQueryData(queryKey), "new");
});

test("failed report reads drop stale values and can recover independently of a successful save", async t => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  t.after(() => client.clear());
  const summary = [...timeReportKey(""), "summary"];
  const entries = [...timeReportKey(""), "entries"];
  client.setQueryData(summary, 2);
  client.setQueryData(entries, ["old"]);
  let available = false;
  const totals = new QueryObserver(client, { queryKey: summary, queryFn: async () => {
    if (!available) throw new Error("Unavailable");
    return 2.5;
  } });
  const list = new QueryObserver(client, { queryKey: entries, queryFn: async () => ["new", "old"] });
  t.after(totals.subscribe(() => {}));
  t.after(list.subscribe(() => {}));
  await refreshTimeReports(client, "T1");
  assert.equal(totals.getCurrentResult().status, "error");
  assert.equal(client.getQueryData(summary), undefined);
  assert.deepEqual(client.getQueryData(entries), ["new", "old"]);
  available = true;
  assert.equal((await totals.refetch()).data, 2.5);
});
