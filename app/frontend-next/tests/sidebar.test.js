const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function renderNavigation(desktop, pathname = "/profile", role = "admin") {
  const { Sidebar, SidebarTrigger } = loadComponentTs("layout/Sidebar.tsx", {
    react: { useSyncExternalStore: () => desktop },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": "a",
    "next/navigation": { usePathname: () => pathname },
    "@tanstack/react-query": {
      useQuery: () => ({ data: { auth_kind: "session", is_active: true, role, app_mode: "production" } }),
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
  const ref = { current: dialog };
  const container = Sidebar({ ref });
  const trigger = SidebarTrigger({ dialogRef: ref });
  const content = container.props.children;
  const tree = content.type(content.props);
  return { container, trigger, tree, dialog, dismissals: () => dismissals };
}

test("the most specific visible destination alone marks the current page", () => {
  const { navigationSections } = loadPureTs("navigation.ts");
  const destinations = navigationSections.flatMap(section => section.items.map(item => item.href));
  const cases = [
    ...destinations.map(href => [href, href]),
    ["/tickets/123", "/tickets"],
    ["/intelligence/demand-patterns", "/intelligence"],
    ["/settings", "/settings"],
    ["/settings/security", "/settings"],
    ["/settings/status", "/settings/status"],
    ["/settings/status/ai", "/settings/status"],
    ["/settings/status/sync", "/settings/status"],
    ["/settings/ai-status", "/settings/status"],
    ["/settings/sync", "/settings/status"],
    ["/settings/statuses", "/settings"],
    ["/settings-old", null],
    ["/profile", "/profile"],
    ["/profile/notifications", "/profile"],
    ["/profiles", null],
    ["/agents", null, "agent"],
    ["/settings", "/settings", "supervisor"],
    ["/settings/status", null, "supervisor"],
  ];
  for (const desktop of [false, true]) {
    for (const [path, expected, role] of cases) {
      const { tree } = renderNavigation(desktop, path, role);
      const current = descendants(tree, "a").filter(link => link.props["aria-current"] === "page");
      assert.deepEqual(current.map(link => link.props.href), expected ? [expected] : [], path);
    }
  }
});

test("only the active desktop link and an opening drawer reveal the current page", () => {
  const scrolls = [];
  const link = { scrollIntoView: options => scrolls.push(options) };
  const desktop = renderNavigation(true, "/intelligence/team-capacity");
  const links = descendants(desktop.tree, "a").filter(item => item.props.ref);
  assert.deepEqual(links.map(item => item.props.href), ["/intelligence"]);
  links[0].props.ref(link);
  links[0].props.ref(null);
  assert.deepEqual(scrolls, [{ block: "nearest" }]);
  const mobile = renderNavigation(false, "/settings/sync");
  const currentTarget = { open: false, querySelector: selector => selector === '[aria-current="page"]' ? link : null };
  mobile.container.props.onToggle({ currentTarget });
  currentTarget.open = true;
  mobile.container.props.onToggle({ currentTarget });
  assert.deepEqual(scrolls, [{ block: "nearest" }, { block: "nearest" }]);
});

test("the navigation trigger keeps its visible Menu text in the accessible name at every mobile width", () => {
  const calls = [];
  const { container, trigger, dialog } = renderNavigation(false);
  dialog.showModal = () => calls.push("open");
  assert.equal(trigger.props["aria-controls"], container.props.id);
  assert.equal(trigger.props["aria-haspopup"], container.type);
  const labels = descendants(trigger, "span");
  const menu = labels.find(span => span.props.children === "Menu");
  const name = trigger.props["aria-label"] ?? labels.map(span => span.props.children).join("");
  assert.equal(name.toLowerCase(), "open navigation menu");
  const classes = menu.props.className.split(/\s+/);
  assert.ok(classes.includes("sr-only"));
  assert.ok(classes.includes("sm:not-sr-only"));
  trigger.props.onClick({ currentTarget: { focus: () => calls.push("focus") } });
  assert.deepEqual(calls, ["focus", "open"]);
});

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
