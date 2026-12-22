const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");

const { accountDraft, accountChanges } = loadPureTs("agent-account.ts");
const account = { id: "alex", name: "Alex", title: "Lead", email: "alex@example.com", role: "supervisor" };

test("each editor starts with its own profile and an empty password", () => {
  const other = { ...account, id: "sara", name: "Sara", email: null, role: "agent", title: null };
  const empty = { name: "", email: "", role: "agent", title: "", password: "" };
  const original = { name: "Alex", email: account.email, title: "Lead", role: "supervisor", password: "" };
  for (const previous of [null, account, other]) {
    const draft = accountDraft(previous);
    Object.assign(draft, { name: "Draft", password: "temporary", role: "admin" });
    assert.deepEqual(accountDraft(account), original);
    assert.deepEqual(accountDraft(null), empty);
    assert.deepEqual(accountDraft(other), { ...empty, name: other.name });
    assert.equal(accountChanges(account, original, false).save, null);
  }
});

test("only changed fields are sent, including an explicitly cleared title", () => {
  const changes = { name: "Sara", title: "", role: "agent", email: "sara@example.com", password: " untouched " };
  for (const demo of [true, false]) {
    for (let mask = 0; mask < 32; mask++) {
      const edits = Object.entries(changes).filter((_, i) => mask & (1 << i));
      const draft = { ...accountDraft(account), ...Object.fromEntries(edits) };
      const expected = Object.fromEntries(edits.filter(([key]) => !demo || key !== "password"));
      const { save } = accountChanges(account, draft, demo);
      assert.deepEqual(save, Object.keys(expected).length ? { kind: "edit", id: account.id, payload: expected } : null);
    }
  }
});

test("creating an account trims profile fields and leaves blank passwords for generation", () => {
  const draft = { ...accountDraft(null), name: " Alex ", email: " alex@example.com ", title: " " };
  const payload = { name: "Alex", email: account.email, role: "agent" };
  assert.deepEqual(accountChanges(null, draft, true).save, { kind: "create", payload });
  assert.deepEqual(accountChanges(null, { ...draft, password: "  1234  " }, true).save.payload, { ...payload, password: "  1234  " });
  for (const field of ["name", "email"]) {
    assert.equal(accountChanges(null, { ...draft, [field]: " " }, false).save, null);
  }
});

test("edits preserve overlong input and measure password and profile limits in Unicode code points", () => {
  for (const [field, limit] of [["name", 120], ["email", 320], ["title", 255], ["password", 1024]]) {
    for (const delta of [-1, 0, 1]) {
      const value = "🔧".repeat(limit + delta);
      const draft = { ...accountDraft(account), [field]: value };
      const { save, errors } = accountChanges(account, draft, false);
      assert.equal(Boolean(errors[field]), delta > 0);
      assert.equal(Boolean(save), delta <= 0);
      assert.equal(draft[field], value);
    }
  }
  for (let length = 1; length <= 8; length++) {
    const draft = { ...accountDraft(account), password: "🔐".repeat(length) };
    assert.equal(Boolean(accountChanges(account, draft, false).save), length === 8);
  }
});

test("closing the editor unmounts drafts and saving blocks dismissal before the mutation reports pending", () => {
  const { loadComponentTs } = require("./helpers/load-pure-ts");
  const { descendants } = require("./helpers/react-tree");
  const React = require("react");
  const rosterState = [];
  let state = rosterState;
  let cursor = 0;
  const calls = [];
  const { default: AgentsPage } = loadComponentTs("../app/agents/page.tsx", {
    react: {
      useState(initial) {
        const index = cursor++;
        const owner = state;
        if (index === owner.length) owner.push(typeof initial === "function" ? initial() : initial);
        return [owner[index], value => { owner[index] = value; }];
      },
      useMemo: factory => factory(),
      useEffect() {},
      useRef: current => ({ current }),
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery: ({ queryKey }) => ({ data: queryKey[0] === "auth-me"
        ? { auth_kind: "session", role: "admin", is_active: true, app_mode: "production" }
        : [] }),
      useInfiniteQuery: () => ({}),
      useMutation: () => ({ isPending: false, mutate: value => calls.push(value) }),
    },
    "lucide-react": require("lucide-react"),
    "@/lib/agent-search": loadPureTs("agent-search.ts"),
    "@/components/ui/SearchField": { SearchField: "search-field" },
    "@/components/admin/DirectoryRefresh": {},
    "@/components/admin/AgentLinkDialog": { AgentLinkDialog: "agent-link-dialog" },
    "@/components/admin/AgentAccessDialog": { AgentAccessDialog: "agent-access-dialog" },
    "@/components/admin/AgentActions": { AgentActions: "agent-actions" },
    "@/components/ui": { Button: "button", Dialog: "dialog" },
    "@/components/layout/PageLayout": { PageFrame: "main", PageHeader: "header" },
    "@/lib/api": { api: {} },
    "@/lib/auth": loadPureTs("auth.ts"),
    "@/lib/agent-account": loadPureTs("agent-account.ts"),
    "@/lib/agent-identity": loadPureTs("agent-identity.ts"),
  });
  const renderPage = () => {
    cursor = 0;
    state = rosterState;
    return AgentsPage();
  };
  const editor = () => React.Children.toArray(renderPage().props.children).find(child => child.props?.onSaved);
  assert.equal(editor(), undefined);
  const open = descendants(renderPage(), "header")[0].props.actions.props.onClick;
  open();
  const mount = () => {
    const instance = editor();
    const fields = [];
    return () => {
      cursor = 0;
      state = fields;
      return instance.type(instance.props);
    };
  };
  const first = mount();
  const inputs = render => descendants(render(), "input").map(input => input.props);
  inputs(first)[3].onChange({ target: { value: "discard me" } });
  first().props.onOpenChange(false);
  assert.equal(editor(), undefined);
  open();
  const second = mount();
  assert.equal(inputs(second)[3].value, "");
  inputs(second)[0].onChange({ target: { value: "Alex" } });
  inputs(second)[1].onChange({ target: { value: account.email } });
  const submit = () => descendants(second(), "form")[0].props.onSubmit({ preventDefault() {} });
  submit();
  submit();
  assert.equal(calls.length, 1);
  assert.equal(second().props.dismissible, false);
  second().props.onOpenChange(false);
  assert.ok(editor());
});
