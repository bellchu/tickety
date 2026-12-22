const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { timeEntryDraft } = loadPureTs("time-entry.ts");

const tickets = [{ id: "T1", subject: "Access" }, { id: "T2", subject: "Access" }];
const draft = { tickets, ticketId: "T1", description: "  Tested access  ", hours: "", minutes: "15", ready: true };

test("time entries require a ticket in the current results and a settled form", () => {
  for (const current of [[], tickets, tickets.slice(1)]) {
    for (const ticketId of ["", "T1", "T2", "T3"]) {
      for (const ready of [false, true]) {
        const state = timeEntryDraft({ ...draft, tickets: current, ticketId, ready });
        const present = current.some(item => item.id === ticketId);
        assert.equal(state.ticket?.id, present ? ticketId : undefined);
        assert.deepEqual(state.entry, ready && present ? { ticketId, description: "Tested access", minutes: 15 } : null);
      }
    }
  }
});

test("time entry totals and payloads match exactly over the entire day", () => {
  for (let h = -1; h <= 25; h++) {
    for (let m = -1; m <= 60; m++) {
      const total = h * 60 + m;
      const valid = h >= 0 && m >= 0 && m < 60 && total > 0 && total <= 1440;
      const state = timeEntryDraft({ ...draft, hours: String(h), minutes: String(m) });
      assert.equal(state.entry?.minutes, valid ? total : undefined);
      assert.equal(state.totalMinutes, valid ? total : null);
      assert.equal(Boolean(state.durationError), !valid);
    }
  }
  for (const [hours, minutes, total] of [["", "", null], ["01", "05", 65], ["1", "", 60], ["", "07", 7]]) {
    const state = timeEntryDraft({ ...draft, hours, minutes });
    assert.equal(state.totalMinutes, total);
    assert.equal(state.entry?.minutes ?? null, total);
    assert.equal(state.durationError, undefined);
  }
});

test("malformed duration parts cannot be truncated or offset by another field", () => {
  for (const part of ["hours", "minutes"]) {
    for (const value of ["-1", "+1", "1.5", "1e1", "1.", ".5", " ", "15m", "1 2", "9".repeat(400)]) {
      const state = timeEntryDraft({ ...draft, hours: "2", [part]: value });
      assert.ok(state.durationError);
      assert.equal(state.entry, null);
      assert.equal(state.totalMinutes, null);
    }
  }
});

test("work notes preserve the full trimmed Unicode text within the API limit", () => {
  for (const symbol of ["a", "李", "𠮷"]) {
    for (const count of [0, 1, 9999, 10000, 10001]) {
      const text = symbol.repeat(count);
      const state = timeEntryDraft({ ...draft, description: "  " + text + "  " });
      assert.equal(state.entry?.description, count && count <= 10000 ? text : undefined);
      assert.equal(Boolean(state.noteError), !count || count > 10000);
    }
  }
  assert.equal(timeEntryDraft({ ...draft, description: "a\0b" }).entry, null);
});
