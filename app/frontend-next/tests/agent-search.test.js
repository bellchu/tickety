const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");

const { agentSearch, rosterCount } = loadPureTs("agent-search.ts");

test("agent searches distinguish invalid input from an unapplied filter without truncation", () => {
  for (const symbol of ["a", "李", "📨"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const term = symbol.repeat(length);
      for (const applied of ["", "another", term]) {
        const search = agentSearch("  " + term + "  ", applied);
        assert.equal(search.term, term);
        assert.equal(Boolean(search.error), length > 200);
        assert.equal(search.pending, length <= 200 && term !== applied);
      }
    }
  }
  const invalid = agentSearch("Sam\0Lee", "");
  assert.match(invalid.error, /null character/);
  assert.equal(invalid.pending, false);
});

test("roster links never show stale totals during filtering, errors or pagination", () => {
  for (const pending of [true, false]) {
    for (const isLoading of [true, false]) {
      for (const isError of [true, false]) {
        for (const hasNextPage of [true, false]) {
          for (const count of [0, 1, 50, 100]) {
            const result = rosterCount(count, { isLoading, isError, hasNextPage }, pending);
            if (pending || isLoading) assert.equal(result, null);
            else if (isError) assert.equal(result, "Unavailable");
            else assert.equal(result, hasNextPage ? count + "+" : String(count));
          }
        }
      }
    }
  }
});

test("directory result announcements cover single identities and partial last pages", () => {
  const { directoryCount } = loadPureTs("agent-search.ts");
  assert.equal(directoryCount(0, 0, 0), "No matching identities");
  assert.equal(directoryCount(0, 1, 1), "1 matching identity");
  for (const size of [25, 50, 100]) {
    for (let total = 2; total <= 250; total++) {
      const offset = Math.floor((total - 1) / size) * size;
      const range = total === offset + 1 ? String(total) : (offset + 1) + "–" + total;
      assert.equal(directoryCount(offset, total - offset, total), "Showing " + range + " of " + total + " identities");
    }
  }
});
