const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const organization = loadPureTs("organization-settings.ts");
const { organizationColor, organizationErrors, organizationFields } = organization;
const { OrganizationFields } = loadComponentTs("settings/OrganizationFields.tsx", {
  "@/lib/organization-settings": organization,
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { Undo2: "icon" },
  "@/components/ui/Button": { IconButton: "button" },
});

test("color previews and validation accept exactly the CSS hex lengths", () => {
  for (const digit of "0123456789abcdefABCDEFgz+-") {
    for (let length = 1; length <= 12; length++) {
      const value = "#" + digit.repeat(length);
      const valid = [3, 4, 6, 8].includes(length) && /[a-f0-9]/i.test(digit);
      assert.equal(organizationColor(" " + value + " "), valid ? value : undefined);
      assert.equal(Boolean(organizationErrors({}, { ORG_PRIMARY_COLOR: value }).ORG_PRIMARY_COLOR), !valid);
    }
  }
  for (const value of ["#123456;", "url(https://example.com)", "123456", "var(--accent)"]) {
    assert.equal(organizationColor(value), undefined);
  }
});

test("new logo values support HTTPS and root-relative paths without embedded credentials", () => {
  for (const value of ["https://example.org/logo.svg", "/images/logo.png", "  HTTPS://例子.test/a?b=1  "]) {
    assert.deepEqual(organizationErrors({}, { ORG_LOGO_URL: value }), {});
  }
  for (const value of ["http://example.org", "https:site", "https://", "https:///x", "//example.org",
    "https://user:pass@example.org/a", "not a URL", "/\\\\example.org", "data:text/plain,x", "javascript:void(0)"]) {
    assert.ok(organizationErrors({}, { ORG_LOGO_URL: value }).ORG_LOGO_URL, value);
  }
});

test("unchanged legacy branding does not block unrelated edits or make empty settings required", () => {
  const baseline = { ORG_LOGO_URL: "legacy", ORG_PRIMARY_COLOR: "green" };
  assert.deepEqual(organizationErrors(baseline, { ...baseline, ORG_NAME: "Example" }), {});
  assert.deepEqual(organizationErrors({}, { ORG_NAME: "", ORG_PRIMARY_COLOR: "", ORG_LOGO_URL: "" }), {});
  for (const { key } of organizationFields) {
    for (const value of [" ", "", "****"]) {
      assert.ok(organizationErrors({ [key]: "saved" }, { [key]: value })[key]);
    }
  }
});

test("each changed input has its own label, error description and undo action", () => {
  for (let mask = 0; mask < 8; mask++) {
    const baseline = { ORG_NAME: "North", ORG_PRIMARY_COLOR: "#abc", ORG_LOGO_URL: "/logo.svg" };
    const values = { ...baseline };
    const changed = organizationFields.filter((_, i) => mask & (1 << i));
    for (const { key } of changed) values[key] = "";
    const errors = organizationErrors(baseline, values);
    const tree = OrganizationFields({ baseline, values, errors });
    const buttons = descendants(tree, "button");
    assert.deepEqual(buttons.map(b => b.props["aria-label"]), changed.map(f => `Undo ${f.label} change`));
    const messages = descendants(tree, "p").map(p => p.props.id);
    const labels = descendants(tree, "label");
    const inputs = descendants(tree, "input");
    assert.equal(inputs.length, 3);
    for (const [i, { props }] of inputs.entries()) {
      assert.equal(labels[i].props.htmlFor, props.id);
      assert.equal(Boolean(props["aria-invalid"]), !props.value);
      assert.equal(messages.includes(props["aria-describedby"]), !props.value);
    }
  }
});
