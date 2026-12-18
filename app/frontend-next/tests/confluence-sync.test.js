const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");

function render(status, dirty = false, provider = "Confluence") {
  const actions = [];
  const { AtlassianSyncPanel } = loadComponentTs("settings/AtlassianSyncPanel.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery: () => ({ data: status }),
      useMutation: () => ({ mutate: (id) => actions.push(id) }),
    },
    "@/lib/api": { api: {} },
    "@/lib/date-time": loadPureTs("date-time.ts"),
    "@/components/ui": {
      Alert: ({ title, children }) => React.createElement("div", null, title, children),
      Badge: ({ children }) => React.createElement("span", null, children),
      Button: ({ children, disabled, onClick }) => {
        if (!disabled && children === "Retry sync") onClick();
        return React.createElement("button", { disabled }, children);
      },
    },
  });
  const html = renderToStaticMarkup(React.createElement(AtlassianSyncPanel, { provider, ready: true, dirty }));
  return { html, actions };
}

const success = {
  id: 41, status: "success", trigger: "scheduled",
  started_at: "2026-04-15T10:00:00Z", finished_at: "2026-04-15T10:01:00Z",
  counts: { scanned: 8, created: 5, updated: 3, unchanged: 3, archived: 4, restored: 0, invalid: 0 },
};
const failure = {
  id: 42, status: "failed", trigger: "manual", started_at: "2026-04-15T10:02:00Z",
  error: "Confluence denied access (HTTP 403).",
};
const status = {
  configured: true, enabled: true, scope: "team.atlassian.net/51",
  next_run_at: "2026-04-15T10:15:00Z", last_success_at: success.finished_at,
  history: [failure, success],
};

test("Confluence history renders counts, schedule and retry for the latest failure", () => {
  const { html, actions } = render(status);
  assert.match(html, /Last successful sync/);
  assert.match(html, /Next scheduled run/);
  assert.match(html, /HTTP 403/);
  assert.match(html, /New<\/dt><dd[^>]*>2/);
  assert.match(html, /Updated<\/dt><dd[^>]*>3/);
  assert.match(html, /Archived<\/dt><dd[^>]*>4/);
  assert.deepEqual(actions, [42]);
});

test("Confluence blocks unsafe retries and distinguishes a paused or unknown schedule", () => {
  const limited = render({ ...status, history: [{ ...failure, retry_after: "2026-04-15T10:03:00Z" }] });
  assert.deepEqual(limited.actions, []);
  assert.match(limited.html, /Retry after/);
  assert.deepEqual(render(status, true).actions, []);
  assert.match(render({ ...status, enabled: false }).html, /Paused/);
  assert.match(render({ configured: true, enabled: true, history: [] }).html, /Awaiting worker/);
  assert.match(render({ ...status, history: [{ ...failure, status: "running", error: null }] }).html,
    /disabled="">Sync now/);
});

test("Jira history shows issue and attachment counts and retries the failed run", () => {
  const run = {
    ...failure, status: "partial", error: "Invalid issue",
    counts: { scanned: 9, new: 3, updated: 4, unchanged: 1, invalid: 1, errors: 0,
      attachments: 2, attachment_errors: 0, historical: 1 },
  };
  const { html, actions } = render({ ...status, scope: "team.atlassian.net/IT", history: [run] }, false, "Jira");
  assert.match(html, /Jira sync status/);
  assert.match(html, /Date range/);
  assert.match(html, /Attachments copied<\/dt><dd[^>]*>2/);
  assert.match(html, /New<\/dt><dd[^>]*>3/);
  assert.match(html, /Invalid<\/dt><dd[^>]*>1/);
  assert.doesNotMatch(html, /Confluence|Archived|Restored/);
  assert.deepEqual(actions, [42]);
  assert.deepEqual(render({ ...status, history: [run] }, true, "Jira").actions, []);
});
