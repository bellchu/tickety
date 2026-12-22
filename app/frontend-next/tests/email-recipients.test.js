const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { recipientSelection } = loadPureTs("email-recipients.ts");
const people = Array.from({ length: 101 }, (_, id) => ({ id: String(id) }));

test("bulk recipient actions describe exactly which unselected matches fit", () => {
  for (let count = 0; count <= 50; count++) {
    const selected = Object.freeze(people.slice(0, count));
    for (let size = 0; size <= 51; size++) {
      const unselected = people.slice(count, count + size).reverse();
      const matches = Object.freeze([...selected.slice(-2), ...unselected, ...unselected]);
      const plan = recipientSelection(selected, matches);
      const expected = unselected.slice(0, 50 - count);
      assert.deepEqual(plan.selectedIds, new Set(selected.map(person => person.id)));
      assert.deepEqual(plan.additions, expected);
      assert.equal(plan.full, count === 50);
      assert.equal(Boolean(plan.hint), count === 50 || size + count > 50);
      if (expected.length) {
        assert.equal(plan.label, expected.length === 1 ? "Add 1 match" : `Add ${expected.length} matches`);
      } else {
        assert.equal(plan.label, count === 50 ? "Limit reached" : matches.length ? "All added" : "Add matches");
      }
      const applied = [...selected, ...plan.additions];
      assert.deepEqual(recipientSelection(applied, matches).additions, []);
    }
  }
});

test("removing a recipient opens just one slot for the first new filtered match", () => {
  const initial = recipientSelection([], people);
  assert.equal(initial.label, "Add 50 matches");
  assert.match(initial.hint, /first 50 unselected/);
  const selected = initial.additions.slice(1);
  const filtered = [people[3], people[71], people[71], people[55]];
  const next = recipientSelection(selected, filtered);
  assert.deepEqual(next.additions, [people[71]]);
  assert.match(next.hint, /first unselected match/);
  const full = recipientSelection([...selected, ...next.additions], filtered);
  assert.equal(full.label, "Limit reached");
  assert.match(full.hint, /Remove a recipient/);
});
