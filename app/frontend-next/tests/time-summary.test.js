const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { timeSummaryMetrics, formatDuration } = loadPureTs("time-entry.ts");

const legacy = { total_hours: 1, today_hours: 0, ticket_count: 2, average_hours_per_ticket: 0.5 };

test("totals preserve each minute of a day and match recorded entry durations", () => {
  for (let minutes = 0; minutes <= 1440; minutes++) {
    const { total, today, average } = timeSummaryMetrics({
      ...legacy, total_minutes: 1440 + minutes, today_minutes: minutes, ticket_count: 1,
    });
    assert.equal(total.text, formatDuration(1440 + minutes));
    assert.equal(today.text, formatDuration(minutes));
    assert.deepEqual(average, total);
  }
});

test("only fractional averages are marked as rounded, including across an hour boundary", () => {
  for (let count = 1; count <= 16; count++) {
    for (let minutes = count; minutes <= 61 * count; minutes++) {
      const result = timeSummaryMetrics({
        ...legacy, total_minutes: minutes, today_minutes: 1, ticket_count: count,
      });
      const rounded = minutes % count !== 0;
      assert.equal(result.average.text, (rounded ? "≈" : "") + formatDuration(Math.round(minutes / count)));
      assert.equal(result.average.spoken.startsWith("About "), rounded);
      assert.deepEqual(result.today, { text: "1m", spoken: "1 minute" });
    }
  }
  const { total, today, average } = timeSummaryMetrics({ ...legacy, total_minutes: 119, today_minutes: 61 });
  assert.equal(total.spoken, "1 hour 59 minutes");
  assert.equal(today.spoken, "1 hour 1 minute");
  assert.deepEqual(average, { text: "≈1h", spoken: "About 1 hour" });
});

test("no tickets has zero duration and no average, even on older servers", () => {
  for (const fields of [{}, { total_minutes: 0, today_minutes: 0 }]) {
    const result = timeSummaryMetrics({
      ...fields, ticket_count: 0, total_hours: 0, today_hours: 0, average_hours_per_ticket: 0,
    });
    assert.deepEqual(result.total, { text: "0m", spoken: "0 minutes" });
    assert.deepEqual(result.today, result.total);
    assert.deepEqual(result.average, { text: "—", spoken: "No average" });
  }
});

test("legacy hour values do not imply minute precision or zero activity", () => {
  const { total, today, average } = timeSummaryMetrics(legacy);
  assert.deepEqual(total, { text: "≈1.0h", spoken: "About 1.0 hour" });
  assert.deepEqual(today, { text: "<0.1h", spoken: "Less than 0.1 hours" });
  assert.equal(average.text, "≈0.5h");
  const short = timeSummaryMetrics({ ...legacy, total_hours: 0, average_hours_per_ticket: 0 });
  assert.equal(short.total.text, "<0.1h");
  assert.equal(short.average.text, "<0.1h");
});
