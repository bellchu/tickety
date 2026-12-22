const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");

const { providerSelection } = loadPureTs("agent-identity.ts");
const agent = { id: "new", provider: "service", binding_id: "a", active: true, user_type: "agent" };
const link = { user_id: "local", provider: "service", binding_id: "a", external_user_id: "old" };

test("only a current, active, unlinked provider agent can be submitted", () => {
  for (const active of [false, true]) {
    for (const user_type of ["agent", "requester"]) {
      for (const owner of [null, "local", "another"]) {
        for (const selectedId of ["", "new", "stale"]) {
          const candidate = { ...agent, active, user_type };
          const links = owner ? [{ ...link, external_user_id: "new", user_id: owner }] : [];
          const { choices, selected } = providerSelection([candidate], links, "local", selectedId);
          const eligible = active && user_type === "agent" && !owner;
          assert.deepEqual(choices, eligible ? [candidate] : []);
          assert.equal(selected, eligible && selectedId === candidate.id ? candidate : undefined);
        }
      }
    }
  }
  assert.equal(providerSelection([], [], "local", agent.id).selected, undefined);
});

test("replacement previews use the exact account, provider and integration binding", () => {
  for (const user_id of ["local", "another"]) {
    for (const binding_id of ["a", "b"]) {
      for (const provider of ["service", "other"]) {
        const previous = { ...link, user_id, binding_id, provider };
        const { replacing } = providerSelection([agent], [previous], "local", "new");
        const match = user_id === "local" && binding_id === "a" && provider === "service";
        assert.equal(replacing, match ? previous : undefined);
      }
    }
  }
});
