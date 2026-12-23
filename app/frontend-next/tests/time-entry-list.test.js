const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");

const jsx = { "react/jsx-runtime": require("react/jsx-runtime") };
const dates = loadPureTs("date-time.ts");
const { TimeEntryList } = loadComponentTs("time/TimeEntryList.tsx", {
  ...jsx,
  "@/components/ui": loadComponentTs("ui/DataList.tsx", {
    ...jsx, "@/lib/utils": { cn: (...names) => names.filter(Boolean).join(" ") },
  }),
  "@/lib/date-time": dates,
  "@/lib/time-entry": loadPureTs("time-entry.ts"),
});

const base = {
  id: 303, ticket_id: "IT-20481-A", entry_date: "2026-12-22T19:40:00",
  description: "Verified access", user_id: "self", user_name: "Maya Chen", minutes: 85,
};

function layouts(entries) {
  const html = renderToStaticMarkup(React.createElement(TimeEntryList, { entries }));
  const cards = [...html.matchAll(/<article\b[^>]*>(.*?)<\/article>/gs)].map(match => match[1]);
  const rows = [...html.matchAll(/<tbody\b[^>]*>(.*?)<\/tbody>/gs)][0][1].match(/<tr\b[^>]*>.*?<\/tr>/gs);
  assert.equal(cards.length, entries.length);
  assert.equal(rows.length, entries.length);
  return [cards, rows];
}

test("cards and table rows distinguish shared ticket prefixes and simultaneous identical logs", () => {
  for (const prefix of ["IT-20481-", "工".repeat(254), "X".repeat(254)]) {
    const entries = [
      { ...base, id: 304, ticket_id: prefix + "B", entry_date: "2026-12-22T17:40:00-05:00" },
      { ...base, ticket_id: prefix + "A" },
      { ...base, id: 302, ticket_id: prefix + "A" },
    ];
    for (const layout of layouts(entries)) {
      for (const [i, entry] of entries.entries()) {
        const date = dates.parseApiDateTime(entry.entry_date);
        const item = layout[i];
        assert.ok(item.includes(">" + entry.ticket_id + "</bdi>"));
        assert.ok(item.includes("Entry #" + entry.id));
        assert.ok(item.includes('dateTime="' + date.toISOString() + '"'));
        assert.ok(item.includes(dates.formatLocalDateTime(date, { dateStyle: "medium" })));
        assert.ok(item.includes(dates.formatLocalDateTime(date, { timeStyle: "short" })));
        assert.match(item, /1h 25m/);
        assert.match(item, /Maya Chen/);
      }
    }
  }
});

test("missing dates and names use visible fallbacks without inventing an instant", () => {
  for (const entry_date of [null, "", "invalid"]) {
    for (const [item] of layouts([{ ...base, entry_date, user_name: null, ticket_id: "T<&>" }])) {
      assert.match(item, /Date unavailable/);
      assert.doesNotMatch(item, /<time\b/);
      assert.match(item, />self</);
      assert.match(item, /T&lt;&amp;&gt;/);
    }
  }
});
