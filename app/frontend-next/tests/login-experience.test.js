const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const source = fs.readFileSync(
  path.join(__dirname, "..", "app", "login", "page.tsx"),
  "utf8",
);

test("login keeps one visible primary heading across responsive layouts", () => {
  assert.equal((source.match(/<h1/g) || []).length, 1);
  assert.match(source, /<h1[^>]*>Welcome back<\/h1>/);
  assert.match(source, /<h2[^>]*>\s*Move support work forward with confidence/);
});

test("login distinguishes credential, rate-limit, and availability failures", () => {
  assert.match(source, /cause instanceof APIError && cause\.status === 401/);
  assert.match(source, /cause instanceof APIError && cause\.status === 429/);
  assert.match(source, /sign-in service is temporarily unavailable/);
});

test("submitting masks the password and keeps failure feedback in the focused form", async () => {
  const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
  const { descendants } = require("./helpers/react-tree");
  const state = [];
  const configRequested = Promise.withResolvers();
  const config = Promise.withResolvers();
  const request = Promise.withResolvers();
  let cursor = 0;
  let initialize;
  const { default: LoginPage } = loadComponentTs("../app/login/page.tsx", {
    react: {
      useState(initial) {
        const index = cursor++;
        if (index === state.length) state.push(initial);
        return [state[index], next => {
          state[index] = typeof next === "function" ? next(state[index]) : next;
        }];
      },
      useEffect: effect => { initialize = effect; },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/navigation": { useRouter: () => ({}) },
    "lucide-react": require("lucide-react"),
    "@/components/layout/TicketyLogo": { TicketyLogo: "span" },
    "@/components/ui": { Button: "button", IconButton: "button", Alert: "aside" },
    "@/lib/api": {
      api: {
        getAuthMe: async () => null,
        getSsoConfig: () => {
          configRequested.resolve();
          return config.promise;
        },
        login: () => request.promise,
      },
      APIError: Error,
    },
    "@/lib/sso-login": loadPureTs("sso-login.ts"),
  });
  function render() {
    cursor = 0;
    const page = LoginPage();
    const [form] = descendants(page, "form");
    const password = descendants(form, "input").find(input => input.props.name === "password");
    const toggle = descendants(form, "button").find(button => button.props["aria-controls"] === "password");
    const [alert] = descendants(form, "aside");
    return { form: form?.props, password: password?.props, toggle: toggle?.props, alert: alert?.props };
  }

  render();
  const previous = global.window;
  try {
    global.window = { location: { search: "" } };
    initialize();
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
  await configRequested.promise;
  config.resolve({ enabled: false, ready: false });
  await config.promise;
  const initial = render();
  assert.equal(initial.password.type, "password");
  assert.equal(initial.toggle.type, "button");
  assert.equal(initial.toggle["aria-label"], "Show password");
  initial.password.onChange({ target: { value: "synthetic input" } });
  initial.toggle.onClick();
  const visible = render();
  assert.equal(visible.toggle["aria-label"], "Hide password");
  assert.equal(visible.password.type, "text");
  assert.equal(visible.password.autoComplete, "current-password");
  assert.equal(visible.password.value, "synthetic input");

  const events = [];
  const submission = {
    preventDefault() {},
    currentTarget: {
      focus: () => events.push("focus"),
      scrollIntoView: options => events.push(options.block),
    },
  };
  const pending = visible.form.onSubmit(submission);
  assert.equal(render().form.tabIndex, -1);
  assert.equal(render().form["aria-busy"], true);
  await render().form.onSubmit(submission);
  assert.deepEqual(events, ["focus", "start"]);
  assert.equal(render().password.type, "password");
  assert.equal(render().toggle.disabled, true);
  request.reject(Object.assign(new Error(), { status: 401 }));
  await pending;
  const retry = render();
  assert.equal(retry.form["aria-busy"], false);
  assert.equal(retry.form["aria-describedby"], retry.alert.id);
  assert.equal(retry.alert.title, "Sign-in failed");
  assert.match(retry.alert.children, /Check your email and password/);
  let focused = false;
  const form = { ...submission.currentTarget, matches: selector => selector === ":focus" && focused };
  const alert = { closest: selector => selector === "form" ? form : null };
  retry.alert.ref(alert);
  retry.alert.ref(null);
  assert.deepEqual(events, ["focus", "start"]);
  focused = true;
  retry.alert.ref(alert);
  assert.deepEqual(events, ["focus", "start", "start"]);
  assert.equal(retry.password.type, "password");
  assert.equal(retry.password.value, "synthetic input");
  assert.equal(retry.toggle.disabled, false);
});
