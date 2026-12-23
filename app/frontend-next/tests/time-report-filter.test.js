const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");

const { TimeReportFilter } = loadComponentTs("time/TimeReportFilter.tsx", {
  react: React,
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/lib/time-entry": loadPureTs("time-entry.ts"),
  "@/components/ui": {
    Button: ({ children }) => React.createElement("button", null, children),
    Alert: ({ title, children, action }) => React.createElement("div", null, title, children, action),
  },
});

function render(options) {
  return renderToStaticMarkup(React.createElement(TimeReportFilter, {
    selectRef: React.createRef(), value: "", tickets: [], onChange() {}, onRetry() {}, ...options,
  }));
}

test("the report filter exposes exactly the requested scope through every refresh", () => {
  const tickets = Array.from({ length: 100 }, (_, i) => ({ id: "T" + i, subject: "Same subject" }));
  for (const value of ["", ...tickets.map(t => t.id), "outside"]) {
    for (const page of [tickets, tickets.slice(25), []]) {
      const html = render({ value, tickets: page, hasMore: true });
      const selected = [...html.matchAll(/<option value="([^"]*)" selected=""/g)];
      assert.deepEqual(selected.map(m => m[1]), [value]);
      const choices = [...html.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
      assert.equal(choices.length, new Set(choices).size);
      assert.deepEqual(new Set(choices), new Set(["", value, ...page.map(t => t.id)]));
      assert.equal(html.includes("Clear ticket filter"), Boolean(value));
    }
  }
});

test("filtering from a recorded entry stays accessible while recent tickets load", () => {
  for (const value of ["", "older-ticket"]) {
    const html = render({ value, loading: true });
    assert.match(html, /<select[^>]*aria-busy="true"/);
    assert.doesNotMatch(html, /disabled|outside the recent list/);
    assert.ok(html.includes(`value="${value}" selected=""`));
    assert.equal(html.includes("Clear ticket filter"), Boolean(value));
  }
  assert.match(render({ hasMore: true }), /filter from a recorded entry/);
});

test("same-subject choices show IDs and the selected subject is readable outside the dropdown", () => {
  const tickets = ["T1", "T2"].map(id => ({ id, subject: "Account & login" }));
  const html = render({ tickets, value: "T2" });
  for (const id of ["T1", "T2"]) assert.match(html, new RegExp(id + " · Account &amp; login</option>"));
  assert.match(html.split("</select>")[1], /Account &amp; login/);
  assert.doesNotMatch(html, /Retry tickets/);
});

test("lookup failures retain the applied ID with a route back to all tickets", () => {
  const html = render({ value: "T1", failed: true });
  assert.match(html, /value="T1" selected=""/);
  assert.match(html, /Clear ticket filter/);
  assert.match(html, /Retry tickets/);
  assert.doesNotMatch(html, /outside the recent list/);
});

test("a receipt identifies the saved ticket and offers to switch only outside the filter", () => {
  for (const value of ["", "T1", "T2"]) {
    for (const ticket_id of ["T1", "T2", "T<&>"]) {
      for (const [minutes, duration] of [[1, "1m"], [60, "1h"], [85, "1h 25m"], [1440, "24h"]]) {
        const html = render({ value, recorded: { id: 304, ticket_id, minutes } });
        const outside = Boolean(value && value !== ticket_id);
        assert.ok(html.includes("Recorded " + duration + " on <bdi>" + (ticket_id === "T<&>" ? "T&lt;&amp;&gt;" : ticket_id) + "</bdi>"));
        assert.equal(html.includes("outside the current filter"), outside);
        assert.equal(html.includes("Show ticket"), outside);
        assert.match(html, /Dismiss/);
        assert.match(html, /Entry #304/);
        assert.doesNotMatch(html, /refreshed/i);
      }
    }
  }
  assert.doesNotMatch(render({ value: "T1" }), /Recorded|Dismiss|Show ticket/);
});
