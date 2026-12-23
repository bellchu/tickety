const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { surveySelection } = loadPureTs("survey-selection.ts");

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

test("survey acceptance requires a saved receipt for this ticket and template", () => {
  const { surveyAccepted } = loadPureTs("survey-selection.ts");
  const requested = { ticketId: "T1", templateId: 1 };
  for (const id of ["srv-01", "", undefined, 1]) {
    for (const ticket_id of ["T1", "T2", undefined]) {
      for (const template_id of [1, 2, null, "1"]) {
        for (const delivery_status of ["accepted", "uncertain", "pending", "failed", "legacy", undefined]) {
          const valid = id === "srv-01" && ticket_id === "T1" && template_id === 1 && delivery_status === "accepted";
          assert.equal(surveyAccepted({ id, ticket_id, template_id, delivery_status }, requested), valid);
        }
      }
    }
  }
  for (const value of [null, undefined, false, {}, []]) assert.equal(surveyAccepted(value, requested), false);
});
