const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { ticketSearchState } = loadPureTs("ticket-search.ts");

test("ticket search only exposes results for a valid, applied query", () => {
  for (const symbol of ["a", "李", "𠮷"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const term = symbol.repeat(length);
      for (const applied of ["", "previous", term]) {
        const state = ticketSearchState(" " + term + " ", applied);
        assert.equal(state.ready, length <= 200 && applied === term);
        assert.equal(Boolean(state.error), length > 200);
      }
    }
  }
  assert.equal(ticketSearchState("a\0b", "a\0b").ready, false);
});

test("the time picker accepts full ticket IDs without changing the survey search limit", () => {
  for (const symbol of ["A", "李", "𠮷"]) {
    for (const length of [200, 201, 254, 255, 256]) {
      const term = symbol.repeat(length);
      const state = ticketSearchState(" " + term, term, 255);
      assert.equal(state.ready, length <= 255);
      assert.equal(state.error, length > 255 ? "Use 255 characters or fewer to search." : undefined);
      assert.equal(ticketSearchState(term, term.slice(1), 255).ready, false);
      assert.equal(ticketSearchState(term, term).ready, length <= 200);
    }
  }
});
