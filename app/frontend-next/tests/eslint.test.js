const assert = require("node:assert/strict");
const test = require("node:test");
const { ESLint } = require("eslint");

const eslint = new ESLint();

async function lintRules(source) {
  const [result] = await eslint.lintText(source, { filePath: "app/example.tsx" });
  return result.messages.map(({ ruleId }) => ruleId);
}

test("frontend lint accepts typed JSX with accessible images and stable keys", async () => {
  const rules = await lintRules(`
    import Image from "next/image";
    export function Gallery({ ids }: { ids: string[] }) {
      return ids.map(id => <Image key={id} src={id} alt={id} />);
    }
  `);
  assert.deepEqual(rules, []);
});

for (const [rule, source] of [
  ["@next/next/no-img-element", '<img alt="Ticket" src="/ticket.png" />'],
  ["react-hooks/rules-of-hooks", 'function Ticket() { if (open) useState(0); }'],
  ["react/no-missing-key", "items.map(item => <li>{item}</li>)"],
  ["jsx-a11y/alt-text", '<Image src="/ticket.png" />'],
  ["jsx-a11y/aria-props", '<button aria-invalid-prop="yes" />'],
  ["import-x/no-anonymous-default-export", "export default () => null"],
  ["no-restricted-syntax", '<input ref="legacy" />'],
]) {
  test(`frontend lint enforces ${rule}`, async () => {
    const rules = await lintRules(source);
    assert.ok(rules.includes(rule), JSON.stringify(rules));
  });
}
