const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

const { TimeReportFilter } = loadComponentTs("time/TimeReportFilter.tsx", {
  react: React,
  "react/jsx-runtime": require("react/jsx-runtime"),
  "@/components/ui": {
    Button: ({ children }) => React.createElement("button", null, children),
    Alert: ({ title, action }) => React.createElement("div", null, title, action),
  },
});

function render(options) {
  return renderToStaticMarkup(React.createElement(TimeReportFilter, {
    value: "", tickets: [], onChange() {}, onRetry() {}, ...options,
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
