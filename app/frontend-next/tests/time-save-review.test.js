const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");

const draft = { ticketId: "T2", minutes: 90, description: "Checked the network" };
const entry = { id: 7, ticket_id: "T2", user_id: "self", entry_date: "2026-12-22T12:00:00Z", ...draft };
const time = loadPureTs("time-entry.ts");

function render(result, reportUserId) {
  let options, request;
  const { TimeSaveReview } = loadComponentTs("time/TimeSaveReview.tsx", {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": { useQuery: query => { options = query; return result; }, useQueryClient: () => ({}) },
    "@/components/ui": {
      Alert: ({ title, children }) => React.createElement("div", null, title, children),
      Button: ({ children, disabled }) => React.createElement("button", { disabled }, children),
      Dialog: ({ title, children, footer }) => React.createElement("div", null, title, children, footer),
    },
    "@/lib/api": { api: { getTimeEntries: params => { request = params; } } },
    "@/lib/time-entry": time,
    "@/lib/date-time": { formatLocalDateTime: value => value },
  });
  const html = renderToStaticMarkup(React.createElement(TimeSaveReview, {
    draft, author: "self", reportUserId, limit: 25,
  }));
  options.queryFn();
  assert.deepEqual(request, { userId: reportUserId, ticketId: "T2", limit: 25, offset: 0 });
  assert.deepEqual(options.queryKey, time.timeEntryPageKey("T2", reportUserId, 25, 0));
  assert.match(html, /Save not confirmed/);
  assert.match(html, /Back to draft/);
  assert.match(html, /Discard draft/);
  assert.doesNotMatch(html, /Record time/);
  return html;
}

test("uncertain writes can be checked without submitting a second entry", () => {
  for (const scope of [undefined, "self"]) {
    const other = { ...entry, id: 9, user_id: "other" };
    for (const hasMore of [true, false]) {
      const html = render({ data: { entries: [other], hasMore } }, scope);
      assert.match(html, /No match found/);
      assert.match(html, /may still be processing/);
      assert.equal(html.includes("latest 25"), hasMore);
    }
    const one = render({ data: { entries: [other, entry] } }, scope);
    assert.match(one, /One matching entry/);
    assert.match(one, /2026-12-22T12:00:00Z/);
    assert.match(one, /Entry #7/);
    const two = render({ data: { entries: [other, { ...entry, id: 8 }, entry] } }, scope);
    assert.match(two, /2 matching entries/);
    assert.match(two, /Latest match · Entry #8/);
    assert.doesNotMatch(two, /Entry #[79]/);
  }
});

test("rechecking, offline and failed reads never present cached matches as fresh results", () => {
  for (const state of ["isFetching", "isPaused", "isError"]) {
    const html = render({ [state]: true, data: { entries: [entry] } });
    assert.doesNotMatch(html, /matching entry|No match found/);
    assert.match(html, state === "isFetching" ? /Checking your recent entries/ : /Entries unavailable/);
    assert.equal(html.includes('disabled=""'), state !== "isError");
  }
});
