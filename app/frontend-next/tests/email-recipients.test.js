const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");
const { recipientSelection } = loadPureTs("email-recipients.ts");
const { SelectedRecipient } = loadComponentTs("email/SelectedRecipient.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { X: "icon" },
});
const people = Array.from({ length: 101 }, (_, id) => ({ id: String(id) }));

test("same-name selections show the exact address and remove the corresponding identity", () => {
  const removed = [];
  for (const { id } of people.slice(0, 50)) {
    const recipient = { id, name: "Alex Kim", email: `alex+${id}@example.test` };
    const button = SelectedRecipient({ recipient, onRemove: () => removed.push(id) });
    assert.equal(button.type, "button");
    assert.equal(button.props.type, "button");
    assert.equal(button.props.id, `remove-${id}`);
    const identity = descendants(button, "bdi");
    assert.deepEqual(identity.map(part => part.props.children), [recipient.name, recipient.email]);
    assert.equal(descendants(button, "span")[0].props.children, "Remove ");
    assert.equal(button.props["aria-label"], undefined);
    assert.equal(identity[1].props.dir, "ltr");
    button.props.onClick();
  }
  assert.deepEqual(removed, people.slice(0, 50).map(person => person.id));
});

test("empty names and names matching the email show and announce the address once", () => {
  const email = "alex@example.test";
  for (const name of ["", "   ", email, ` ${email.toUpperCase()} `]) {
    const button = SelectedRecipient({ recipient: { id: "local:1", name, email } });
    assert.deepEqual(descendants(button, "bdi").map(part => part.props.children), [email]);
    assert.equal(descendants(button, "span")[0].props.children, "Remove ");
  }
});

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
