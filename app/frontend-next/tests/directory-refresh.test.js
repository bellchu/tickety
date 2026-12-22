const assert = require("node:assert/strict");
const test = require("node:test");
const { MutationObserver, QueryClient } = require("@tanstack/react-query");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");

const { directoryNotice } = loadPureTs("directory-refresh.ts");
const summary = { total: 20, created: 3, updated: 2, unchanged: 15, deactivated: 1, errors: 0, group_errors: 0, error_details: [], memberships: 17 };

test("provider status, identity and group errors all determine the refresh notice", () => {
  for (const status of ["completed", "completed_with_errors", "failed"]) {
    for (const errors of [0, 1, 2]) {
      for (const group_errors of [0, 1, 2]) {
        const notice = directoryNotice({ status, result: { ...summary, errors, group_errors } });
        if (status === "failed") {
          assert.equal(notice.variant, "danger");
          assert.doesNotMatch(notice.summary, /new|updated/);
        } else {
          assert.equal(notice.variant, status === "completed" && !errors && !group_errors ? "success" : "warning");
          assert.match(notice.summary, /20 fetched · 3 new · 2 updated · 15 unchanged · 1 deactivated · 17 memberships/);
        }
        assert.equal(notice.summary.includes("identity error"), errors > 0);
        assert.equal(notice.summary.includes("group error"), group_errors > 0);
      }
    }
  }
  assert.match(directoryNotice({ status: "completed", result: { ...summary, memberships: 1 } }).summary, /1 membership$/);
  assert.equal(directoryNotice({ status: "skipped", reason: "directory_sync_already_running" }).variant, "info");
  assert.equal(directoryNotice({ status: "completed" }).variant, "danger");
  assert.equal(directoryNotice({ status: "unknown", result: summary }).variant, "danger");
});

test("directory refresh explains access problems once without leaking raw provider details", () => {
  for (const [detail, message] of [
    ["external_agent_fetch_failed:account_suspended", /The Freshservice account is suspended/],
    ["external_agent_fetch_failed:http_status_403", /Freshservice denied access to the agent directory/],
    ["external_requester_fetch_failed:http_status_403", /requester-read permission/],
    ["external_agent_fetch_failed:http_status_401", /Freshservice rejected the configured credential/],
    ["external_group_fetch_failed:InternalError", /group access/],
    ["private details", /provider connection/],
  ]) {
    const { details } = directoryNotice({ status: "failed", result: { ...summary, error_details: [detail, detail] } });
    assert.equal(details.length, 1);
    assert.match(details[0], message);
    assert.ok(!details[0].includes(detail));
  }
});

test("the same refresh stays locked across observers until identity and membership reads settle", async () => {
  const client = new QueryClient();
  const read = Promise.withResolvers();
  const started = Promise.withResolvers();
  const calls = [];
  const requests = [];
  client.invalidateQueries = ({ queryKey }) => {
    calls.push(queryKey);
    started.resolve();
    return read.promise;
  };
  const { useDirectoryRefresh } = loadComponentTs("admin/DirectoryRefresh.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/components/ui": {},
    "@/lib/api": { api: { syncExternalUsers: async () => ({ status: "completed", result: summary }) } },
    "@/lib/directory-refresh": { directoryNotice },
    "@tanstack/react-query": {
      useQueryClient: () => client,
      useIsMutating: filters => client.isMutating(filters),
      useMutation(options) {
        const observer = new MutationObserver(client, options);
        return { mutate: () => requests.push(observer.mutate()) };
      },
    },
  });
  const first = useDirectoryRefresh();
  first.refresh();
  first.refresh();
  assert.equal(useDirectoryRefresh().pending, true);
  await started.promise;
  useDirectoryRefresh().refresh();
  assert.equal(requests.length, 1);
  assert.deepEqual(calls, [
    ["external-users"], ["agent-identity-links"], ["agent-workspace"],
    ["routing", "directory-people"], ["routing", "directory-person"],
  ]);
  read.resolve();
  await requests[0];
  assert.equal(useDirectoryRefresh().pending, false);
  first.refresh();
  assert.equal(requests.length, 2);
  await requests[1];
  client.clear();
});
