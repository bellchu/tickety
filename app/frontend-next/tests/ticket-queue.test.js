const assert = require("node:assert/strict");
const test = require("node:test");
const { QueryClient } = require("@tanstack/react-query");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { ticketQueueKey, ticketSearch, ticketPreferenceKey, bulkTicketIds, canAssignTicket } = loadPureTs("ticket-queue.ts");

test("bulk actions never include hidden tickets or partially apply after a refresh", () => {
  const ids = ["a", "b", "c", "d"];
  const subsets = Array.from({ length: 2 ** ids.length }, (_, mask) =>
    ids.filter((_, index) => mask & (1 << index)));
  for (const page of subsets) {
    for (const selection of subsets) {
      const visible = selection.every((id) => page.includes(id));
      assert.deepEqual(bulkTicketIds(page, new Set(selection)), visible ? selection : []);
    }
  }
  const largePage = Array.from({ length: 101 }, (_, i) => String(i));
  assert.deepEqual(bulkTicketIds(largePage, new Set(largePage)), []);
  assert.equal(bulkTicketIds(largePage, new Set(largePage.slice(0, 100))).length, 100);
});

test("queue and per-account preferences stay separate while ticket writes invalidate every page", async () => {
  const client = new QueryClient();
  const first = ticketQueueKey("a", { offset: 0 });
  const second = ticketQueueKey("a", { offset: 10 });
  const other = ticketQueueKey("b", { offset: 0 });
  client.setQueryData(first, [1]);
  assert.equal(client.getQueryData(other), undefined);
  client.setQueryData(second, [2]);
  await client.invalidateQueries({ queryKey: ["tickets"] });
  assert.equal(client.getQueryState(first).isInvalidated, true);
  assert.equal(client.getQueryState(second).isInvalidated, true);
  assert.equal(ticketPreferenceKey("views", undefined), null);
  assert.notEqual(ticketPreferenceKey("views", "a/b"), ticketPreferenceKey("views", "a%2Fb"));
  client.clear();
});

test("search counts trimmed Unicode code points without truncating the draft", () => {
  for (const char of ["A", "📝"]) {
    const term = char.repeat(200);
    assert.deepEqual(ticketSearch(" " + term + " "), { term, tooLong: false });
    assert.deepEqual(ticketSearch(term + char), { term: term + char, tooLong: true });
  }
  assert.deepEqual(ticketSearch("   "), { term: "", tooLong: false });
});

test("bulk assignees match the server's active operational roles", () => {
  for (const role of ["agent", "Supervisor", "ADMIN", "requester", ""]) {
    assert.equal(canAssignTicket({ is_active: false, role }), false);
    assert.equal(canAssignTicket({ is_active: true, role }), !["requester", ""].includes(role));
  }
});
