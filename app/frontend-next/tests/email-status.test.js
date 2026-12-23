const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { EmailStatus } = loadComponentTs("email/EmailStatus.tsx", {
  "react/jsx-runtime": require("react/jsx-runtime"),
  react: { useRef: current => ({ current }) },
  "next/link": { default: "a" },
  "lucide-react": { ShieldCheck: "icon" },
  "@/components/ui": { Alert: "alert", Button: "button", EmptyState: "empty" },
});

function render({ failure, checking = false, allowed = true, role = "agent", configured = true, online = true, pending = false }) {
  const events = [];
  function query(name, data) {
    return {
      data, isError: failure === name, isFetching: checking,
      refetch: () => events.push(name),
    };
  }
  const region = EmailStatus({
    auth: query("access", { role, app_mode: "production", auth_kind: "session" }),
    status: query("provider", { configured }),
    allowed: allowed && failure !== "access", online, pending,
  });
  assert.equal(region.type, "section");
  assert.equal(region.props.tabIndex, -1);
  assert.equal(region.props["aria-label"], "Email status");
  region.props.ref.current = {
    focus: () => events.push("focus"),
    scrollIntoView: () => events.push("scroll"),
  };
  const alert = descendants(region, "alert")[0]?.props;
  return { region, alert, events };
}

test("access and provider retries focus the status region before refetching just the failed check", () => {
  for (const failure of ["access", "provider"]) {
    const { alert, events } = render({ failure });
    assert.equal(alert.variant, "danger");
    alert.action.props.onClick();
    assert.deepEqual(events, ["focus", "scroll", failure]);
    const checking = render({ failure, checking: true });
    assert.equal(checking.alert.title, failure === "access" ? "Checking email access…" : "Checking email status…");
    assert.equal(checking.alert.action, undefined);
    assert.deepEqual(checking.events, []);
    const ready = render({});
    assert.equal(ready.alert.title, "SendGrid is ready");
    assert.deepEqual(ready.events, []);
  }
});

test("unavailable access, offline drafts and setup guidance take precedence over stale status", () => {
  for (const online of [true, false]) {
    for (const pending of [true, false]) {
      for (const role of ["agent", "supervisor", "admin"]) {
        for (const configured of [true, false]) {
          const options = { online, pending, role, configured };
          const denied = render({ ...options, allowed: false });
          assert.equal(denied.alert, undefined);
          assert.equal(descendants(denied.region, "empty")[0].props.title, "Email access is unavailable");
          const { alert, events } = render(options);
          if (!online) {
            assert.equal(alert.title, "Email offline");
            assert.match(alert.children, pending ? /confirm delivery/ : /edit your draft/);
            assert.equal(render({ ...options, failure: "provider" }).alert.title, "Email offline");
          } else {
            assert.equal(alert.title, configured ? "SendGrid is ready" : "SendGrid setup required");
          }
          assert.equal(alert.action?.props.href, online && !configured && role === "admin" ? "/settings#settings-email" : undefined);
          assert.deepEqual(events, []);
        }
      }
    }
  }
});
