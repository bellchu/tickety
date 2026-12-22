const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function renderNavigation(desktop, pathname = "/profile") {
  const { Sidebar } = loadComponentTs("layout/Sidebar.tsx", {
    react: { useSyncExternalStore: () => desktop },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": "a",
    "next/navigation": { usePathname: () => pathname },
    "@tanstack/react-query": {
      useQuery: () => ({ data: { auth_kind: "session", is_active: true, role: "admin", app_mode: "production" } }),
    },
    "@/lib/api": { api: {} },
    "@/lib/auth": loadPureTs("auth.ts"),
    "@/lib/navigation": loadPureTs("navigation.ts"),
    "@/lib/utils": { cn: require("clsx").clsx },
    "@/components/layout/TicketyLogo": { TicketyLogo: "span" },
    "@/components/layout/LoginLink": { LoginLink: "a" },
    "@/components/layout/LogoutButton": { LogoutButton: "logout-button" },
    "@/components/icons/ProductIcon": { ProductIcon: "span" },
    "lucide-react": require("lucide-react"),
  });
  let dismissals = 0;
  const dialog = { close: () => dismissals++ };
  const container = Sidebar({ ref: { current: dialog } });
  const content = container.props.children;
  const tree = content.type(content.props);
  return { container, tree, dialog, dismissals: () => dismissals };
}

test("mobile navigation starts closed and only backdrop clicks dismiss the container", () => {
  const { container, dialog, dismissals } = renderNavigation(false);
  assert.equal(container.type, "dialog");
  assert.equal(container.props.id, "app-navigation");
  assert.equal(container.props["aria-label"], "Application navigation");
  assert.equal(container.props.open, undefined);
  container.props.onClick({ target: {}, currentTarget: dialog });
  assert.equal(dismissals(), 0);
  container.props.onClick({ target: dialog, currentTarget: dialog });
  assert.equal(dismissals(), 1);
});

test("mobile and desktop expose identical links and only mobile has dismissal controls", () => {
  const mobile = renderNavigation(false);
  const desktop = renderNavigation(true);
  assert.equal(desktop.container.type, "aside");
  assert.equal(desktop.container.props["aria-modal"], undefined);
  assert.equal(descendants(desktop.tree, "button").length, 0);
  const [close] = descendants(mobile.tree, "button");
  assert.equal(close.props["aria-label"], "Close navigation");
  close.props.onClick();
  const links = descendants(mobile.tree, "a");
  assert.deepEqual(links.map(link => link.props.href), descendants(desktop.tree, "a").map(link => link.props.href));
  assert.ok(links.some(link => link.props.href === "/requirements"));
  for (const link of links) link.props.onClick();
  assert.equal(mobile.dismissals(), links.length + 1);
});
