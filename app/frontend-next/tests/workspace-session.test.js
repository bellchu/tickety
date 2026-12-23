const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");
const { QueryClient } = require("@tanstack/react-query");

const agent = { id: "1", role: "agent", is_active: true, auth_kind: "session", app_mode: "production" };

function harness(pathname = "/email") {
  const queryClient = new QueryClient();
  const requests = [];
  const hooks = [];
  let cursor;
  let effect;
  let cleanup;
  const { AppShell } = loadComponentTs("layout/AppShell.tsx", {
    react: {
      useState(initial) {
        const index = cursor++;
        if (hooks.length === index) hooks.push(initial);
        return [hooks[index], next => {
          hooks[index] = typeof next === "function" ? next(hooks[index]) : next;
        }];
      },
      useRef(value) {
        return hooks[cursor++] ??= { current: value };
      },
      useEffect(run) { effect = run; },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/navigation": { usePathname: () => pathname, useRouter: () => ({}) },
    "next/link": "a",
    "@/components/layout/AppExperience": { AppExperience: "div" },
    "@/components/layout/Footer": { Footer: "footer" },
    "@/components/layout/LoginLink": { LoginLink: "a" },
    "@/components/layout/Sidebar": { Sidebar: "aside", SidebarTrigger: "button" },
    "@/components/layout/TicketyLogo": { TicketyLogo: "span" },
    "@/components/ui": { Button: "button" },
    "@/lib/navigation": loadPureTs("navigation.ts"),
    "@/lib/api": {
      queryClient,
      APIError: Error,
      api: {
        getAuthMe() {
          const check = Promise.withResolvers();
          requests.push(check);
          return check.promise;
        },
      },
    },
  });
  function render() {
    cursor = 0;
    const shell = AppShell({ children: "private content" });
    return typeof shell.type === "function" ? shell.type(shell.props) : shell;
  }
  function check() {
    cleanup?.();
    cleanup = effect();
    return requests.at(-1);
  }
  return { render, check, queryClient, unmount: () => cleanup?.() };
}

test("session recovery maintains an operable retry control and focuses content only when still requested", async () => {
  for (const focused of [true, false]) {
    const { render, check, queryClient } = harness();
    queryClient.setQueryData(["private"], "hidden");
    assert.equal(descendants(render(), "button").length, 0);
    for (let failure = 0; failure < 3; failure++) {
      const request = check();
      request.reject(new Error("Service unavailable"));
      await assert.rejects(request.promise);
      assert.equal(queryClient.getQueryData(["private"]), undefined);
      const [retry] = descendants(render(), "button");
      assert.equal(retry.props.children, "Retry session check");
      assert.ok(!retry.props["aria-disabled"]);
      retry.props.onClick();
      const pending = render();
      const [busy] = descendants(pending, "button");
      assert.equal(busy.type, retry.type);
      assert.equal(busy.props["aria-busy"], true);
      assert.equal(busy.props["aria-disabled"], true);
      assert.ok(!busy.props.disabled);
      assert.equal(busy.props.onClick, undefined);
      assert.equal(descendants(pending, "aside").length, 0);
      busy.props.ref.current = { matches: selector => selector === ":focus" && focused };
    }
    const success = check();
    success.resolve(agent);
    await success.promise;
    const [main] = descendants(render(), "main");
    assert.equal(main.props.id, "main-content");
    let focuses = 0;
    const node = { focus: () => { focuses++; } };
    main.props.ref(node);
    descendants(render(), "main")[0].props.ref(node);
    assert.equal(focuses, Number(focused));
    assert.deepEqual(queryClient.getQueryData(["auth-me"]), agent);
    queryClient.clear();
  }
});

test("a fresh check does not focus the workspace and clears cached data across authorization changes", async () => {
  for (const previous of [agent, { id: "2" }, { role: "admin" }, { auth_kind: "demo_fallback" }, { app_mode: "demo" }, { is_active: false }]) {
    const { render, check, queryClient } = harness();
    queryClient.setQueryData(["auth-me"], { ...agent, ...previous });
    queryClient.setQueryData(["private"], "saved");
    render();
    const request = check();
    request.resolve(agent);
    await request.promise;
    const [main] = descendants(render(), "main");
    main.props.ref({ focus: () => assert.fail("unexpected focus") });
    assert.equal(queryClient.getQueryData(["private"]), previous === agent ? "saved" : undefined);
    queryClient.clear();
  }
});

test("cancelled checks cannot restore a session, and public routes clear the previous account", async () => {
  const { render, check, unmount, queryClient } = harness();
  render();
  const request = check();
  unmount();
  request.resolve(agent);
  await request.promise;
  assert.equal(queryClient.getQueryData(["auth-me"]), undefined);
  for (const path of ["/login", "/portal", "/portal/tickets"]) {
    const page = harness(path);
    page.queryClient.setQueryData(["auth-me"], agent);
    page.render();
    assert.equal(page.check(), undefined);
    assert.equal(page.queryClient.getQueryData(["auth-me"]), undefined);
  }
});
