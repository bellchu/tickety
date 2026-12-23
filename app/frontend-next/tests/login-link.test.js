const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { safeNextPath, ssoLoginUrl } = loadPureTs("sso-login.ts");

function render(pathname, search, props) {
  const { LoginLink } = loadComponentTs("layout/LoginLink.tsx", {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": "a",
    "next/navigation": { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(search) },
    "lucide-react": require("lucide-react"),
    "@/lib/utils": { cn: require("clsx").clsx },
  });
  return LoginLink(props || {}).props;
}

function destination(link) {
  const url = new URL(link.href, "https://tickety.invalid");
  assert.equal(url.pathname, "/login");
  assert.deepEqual([...url.searchParams.keys()], ["next"]);
  const next = safeNextPath(url.search);
  const sso = new URL(ssoLoginUrl(next), url);
  assert.equal(sso.searchParams.get("next"), next);
  return new URL(next, url);
}

test("sign-in returns to the selected initiative or agent queue through password and SSO flows", () => {
  for (const value of ["pilot", "case/42", "a+b & c=2", "准备 🚀", "10%#?", "//example.test"]) {
    for (const [pathname, selection] of [
      ["/requirements", { initiative: value }],
      ["/agent", { scope: "team", team: value, folder: "needs_reply", ticket: value }],
      ["/agent", { folder: "starred", ticket: value }],
    ]) {
      const query = new URLSearchParams({ ...selection, next: "//example.test", unrelated: "omit" });
      const target = destination(render(pathname, query));
      assert.equal(target.origin, "https://tickety.invalid");
      assert.equal(target.pathname, pathname);
      assert.deepEqual(Object.fromEntries(target.searchParams), selection);
    }
  }
});

test("navigation keeps the first active selection, skips empty and unrelated values and respects the portal override", () => {
  for (const [pathname, search, expected] of [
    ["/requirements", "initiative=one&initiative=two&ticket=3", "/requirements?initiative=one"],
    ["/requirements", "initiative=&folder=closed", "/requirements"],
    ["/agent", "initiative=example&team=&ticket=9", "/agent?ticket=9"],
    ["/agent", "", "/agent"],
    ["/tickets/45", "ticket=36&scope=team", "/tickets/45"],
  ]) {
    assert.equal(destination(render(pathname, search)).href, "https://tickety.invalid" + expected);
  }
  let closed = 0;
  const portal = render("/portal", "ticket=25", { nextPath: "/", onNavigate: () => closed++ });
  assert.equal(portal.href, "/login?next=%2F");
  portal.onClick();
  assert.equal(closed, 1);
});
