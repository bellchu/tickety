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
