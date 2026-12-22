const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponentTs } = require("./helpers/load-pure-ts");

class APIError extends Error {
  constructor(status) {
    super("Mapping changed");
    this.status = status;
  }
}

const selected = { id: "next", name: "Sam Lee", email: "other@example.org", provider: "desk", external_id: "101", binding_id: "support" };
const previous = { id: 5, external_name: "Sam Lee", external_user_id: "prior", provider: "desk", external_id: "100" };
const saved = { ...previous, external_user_id: "next", external_id: "101" };

function review(replacing, email) {
  const calls = [];
  const refresh = Promise.withResolvers();
  const queryClient = {
    invalidateQueries: ({ queryKey }) => {
      calls.push(queryKey);
      return refresh.promise;
    },
    setQueriesData: ({ predicate }, update) => {
      assert.equal(predicate({ queryKey: ["agent-identity-links", ["other"]] }), false);
      assert.equal(predicate({ queryKey: ["agent-identity-links", ["other", "account"]] }), true);
      const unrelated = { ...previous, id: 8 };
      assert.deepEqual(update(replacing ? [previous, unrelated] : [unrelated]), [unrelated, saved]);
      assert.equal(update(undefined), undefined);
    },
  };
  const { AgentLinkDialog } = loadComponentTs("admin/AgentLinkDialog.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": {
      useQueryClient: () => queryClient,
      useMutation: options => ({ mutateAsync: () => options.mutationFn().then(options.onSuccess) }),
    },
    "@/components/ui": { ConfirmDialog: "confirmation" },
    "@/lib/api": { APIError, api: { setAgentIdentityLink: async (...args) => {
      calls.push(args);
      return saved;
    } } },
  });
  const props = {
    change: { selected, replacing },
    user: { id: "account", name: "Sam Lee", email },
    onCancel: () => calls.push("cancel"),
    onConflict: message => calls.push(message),
    onSaved: message => calls.push(message),
  };
  return { calls, refresh, dialog: AgentLinkDialog(props).props };
}

test("same-name identities remain distinct on review and save waits for all refreshes", async () => {
  for (const replacing of [previous, undefined]) {
    for (const email of ["sam@example.org", null]) {
      const { calls, refresh, dialog } = review(replacing, email);
      const text = renderToStaticMarkup(dialog.description);
      for (const value of [email || "account", selected.email, "desk #101", selected.binding_id]) {
        assert.ok(text.includes(value));
      }
      assert.equal(text.includes("desk #100"), Boolean(replacing));
      assert.equal(dialog.confirmLabel, replacing ? "Replace identity" : "Link identity");
      assert.deepEqual(calls, []);
      const complete = dialog.onConfirm();
      await Promise.resolve();
      assert.deepEqual(calls, [
        ["account", "next", replacing ? "prior" : null],
        ["agent-identity-links"],
        ["external-users", "agent-identity-picker"],
        ["agent-workspace"],
      ]);
      refresh.resolve();
      await complete;
      assert.ok(calls.at(-1).includes(`Sam Lee (desk #101) to Sam Lee (${email || "account"})`));
    }
  }
});

test("cancelling review leaves the mapping untouched", () => {
  const { dialog, calls } = review(previous);
  dialog.onOpenChange(false);
  assert.deepEqual(calls, ["cancel"]);
});
