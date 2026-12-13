const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("primary product surfaces use the Tickety OPS Tower identity", () => {
  const brand = read("lib", "brand.ts");
  const logo = read("components", "layout", "TicketyLogo.tsx");
  const sidebar = read("components", "layout", "Sidebar.tsx");
  const layout = read("app", "layout.tsx");
  const manifest = read("app", "manifest.ts");
  const socialCard = read("public", "brand", "tickety-social-card.svg");

  assert.match(brand, /PRODUCT_NAME = "Tickety OPS Tower"/);
  assert.match(logo, /\{PRODUCT_NAME\}/);
  assert.match(logo, /aria-label=\{PRODUCT_LOCKUP_NAME\}/);
  assert.match(sidebar, /<TicketyLogo inverse size="md" \/>/);
  assert.match(layout, /applicationName: PRODUCT_NAME/);
  assert.match(layout, /title: PRODUCT_MARKETING_TITLE/);
  assert.match(manifest, /short_name: PRODUCT_NAME/);
  assert.match(socialCard, /Tickety OPS Tower/);
});

test("all mark variants preserve the two Precision Window paths", () => {
  const paths = (svg) => Array.from(svg.matchAll(/<path d="([^"]+)"/g), (match) => match[1]);
  const primary = read("public", "brand", "tickety-mark.svg");
  const reversed = read("public", "brand", "tickety-mark-reversed.svg");
  const icon = read("app", "icon.svg");

  assert.equal(paths(primary).length, 2);
  assert.match(primary, /fill="#0A0B0D"/);
  assert.match(reversed, /fill="#FFFFFF"/);
  assert.match(icon, /<rect .*fill="#0A0B0D"/);
  for (const variant of [reversed, icon, read("public", "brand", "tickety-social-card.svg")]) {
    assert.deepEqual(paths(variant).slice(0, 2), paths(primary));
  }
});
