const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadPureTs } = require("./helpers/load-pure-ts");
const { timeEntryPagination } = loadPureTs("time-entry.ts");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("time entry API clients expose bounded response-header pagination", () => {
  const api = read("lib", "api.ts");
  const types = read("lib", "types.ts");

  assert.match(types, /export interface TimeEntryPage/);
  assert.ok((api.match(/fetchAPIResponse<import\("\.\/types"\)\.TimeEntry\[\]>/g) || []).length >= 2);
  assert.ok((api.match(/response\.headers\.get\("x-page-limit"\)/g) || []).length >= 2);
  assert.ok((api.match(/response\.headers\.get\("x-page-offset"\)/g) || []).length >= 2);
  assert.ok((api.match(/response\.headers\.get\("x-has-more"\) === "true"/g) || []).length >= 2);
  assert.match(api, /encodeURIComponent\(ticketId\)/);
});

test("time page keeps each view bounded and exposes explicit pagination", () => {
  const page = read("app", "time", "page.tsx");

  assert.match(page, /const TIME_ENTRY_PAGE_SIZE = 25/);
  assert.match(page, /const \[entryOffset, setEntryOffset\] = useState\(0\)/);
  assert.match(page, /limit: TIME_ENTRY_PAGE_SIZE/);
  assert.match(page, /offset: entryOffset/);
  assert.match(page, /entriesQuery\.data\?\.entries \?\? \[\]/);
  assert.match(page, /aria-label="Time entry pagination"/);
  assert.match(page, /href="#time-pagination"/);
  assert.match(page, /<nav id="time-pagination" tabIndex=\{-1\}/);
  assert.match(page, />Previous<\/Button>/);
  assert.match(page, />Next<\/Button>/);
  assert.match(page, /const changeTicket = \(ticketId: string\) => \{\s*setTicketFilter\(ticketId\);\s*setEntryOffset\(0\);/);
  assert.match(page, /onChange=\{changeTicket\}/);
  assert.match(page, /onFilter=\{ticketFilter \? undefined : changeTicket\}/);
});

test("pagination keeps a route back through unavailable and empty later pages", () => {
  for (const limit of [1, 25, 200]) {
    for (const page of [1, 2, 3, 40]) {
      for (const count of new Set([0, 1, limit])) {
        for (const hasMore of [false, true]) {
          const offset = (page - 1) * limit;
          const base = { offset, limit, count, hasMore };
          for (const state of ["pending", "paused", "failed", "settled"]) {
            const result = timeEntryPagination({ ...base, [state]: true });
            assert.equal(result.page, page);
            assert.equal(result.previous, page > 1 ? offset - limit : null);
            const visible = state === "settled" && count > 0;
            assert.equal(result.next, visible && hasMore ? offset + limit : null);
            const range = count === 1 ? String(offset + 1) : (offset + 1) + "–" + (offset + count);
            assert.equal(result.range, visible ? range : null);
            assert.equal(result.status.includes("Showing"), visible);
            if (visible) {
              assert.ok(result.status.startsWith("Page " + page + " · Showing " + range));
              assert.equal(result.status.includes("More available"), hasMore);
            } else if (state === "settled") {
              assert.equal(result.state, page === 1 ? "empty" : "pastEnd");
              if (page > 1) assert.equal(result.status, "No entries on page " + page);
            } else {
              assert.equal(result.state, state === "pending" ? "loading" : state);
              assert.match(result.status, new RegExp("page " + page, "i"));
            }
          }
        }
      }
    }
  }
});

test("an offline request cannot claim an empty report or a live page of results", () => {
  for (const count of [0, 25]) {
    const result = timeEntryPagination({ offset: 25, limit: 25, pending: true, paused: true, count, hasMore: true });
    assert.equal(result.state, "paused");
    assert.equal(result.previous, 0);
    assert.equal(result.next, null);
    assert.match(result.status, /connection to load page 2/);
  }
});
