const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { surveySelection, surveyTicketSearch } = loadPureTs("survey-selection.ts");

test("survey search only exposes results for a valid, applied query", () => {
  for (const symbol of ["a", "李", "𠮷"]) {
    for (const length of [0, 1, 199, 200, 201]) {
      const term = symbol.repeat(length);
      for (const applied of ["", "previous", term]) {
        const state = surveyTicketSearch(" " + term + " ", applied);
        assert.equal(state.ready, length <= 200 && applied === term);
        assert.equal(Boolean(state.error), length > 200);
      }
    }
  }
  assert.equal(surveyTicketSearch("a\0b", "a\0b").ready, false);
});

test("survey delivery always uses the ticket and active template present in the displayed options", () => {
  const tickets = Object.freeze([{ id: "T1" }, { id: "T2" }]);
  const templates = Object.freeze([{ id: 1, is_active: true }, { id: 2, is_active: false }]);
  for (const current of [[], tickets.slice(1), tickets]) {
    for (const available of [[], templates]) {
      for (const ticketId of ["", "T1", "T2", "T3"]) {
        for (const templateId of ["", "1", "2", "3"]) {
          for (const ready of [false, true]) {
            const state = surveySelection({ tickets: current, templates: available, ticketId, templateId, ready });
            const present = current.some(ticket => ticket.id === ticketId);
            const active = available.length > 0 && templateId === "1";
            assert.equal(state.ticket?.id, present ? ticketId : undefined);
            assert.equal(state.template?.id, active ? 1 : undefined);
            assert.deepEqual(state.delivery, ready && present && active ? { ticketId, templateId: 1 } : null);
          }
        }
      }
    }
  }
});

test("replacing search results cannot submit an ID which disappeared during the request", () => {
  const input = { ticketId: "T1", templateId: "1", templates: [{ id: 1, is_active: true }], ready: true };
  const tickets = [{ id: "T1" }];
  assert.deepEqual(surveySelection({ ...input, tickets }).delivery, { ticketId: "T1", templateId: 1 });
  assert.equal(surveySelection({ ...input, tickets: [] }).delivery, null);
  const refreshed = surveySelection({ ...input, tickets: [{ id: "T2" }] });
  assert.equal(refreshed.ticket, undefined);
  assert.equal(refreshed.delivery, null);
});
