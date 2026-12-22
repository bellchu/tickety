const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const targets = loadPureTs("sla-targets.ts");
const { slaDefaults, slaErrors, slaTargets } = targets;
const { editSettings, settingsPayload, remainingSettings } = loadPureTs("settings-draft.ts");
const { SlaTargets } = loadComponentTs("settings/SlaTargets.tsx", {
  "@/lib/sla-targets": targets,
  "@/components/ui/Button": { IconButton: "button" },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { Undo2: "icon" },
});

test("global hours match resolution defaults and stay out of unrelated updates", () => {
  const baseline = slaDefaults({ SLA_P1_HOURS: "8", SLA_P2_HOURS: "" });
  assert.deepEqual(slaDefaults(), {
    SLA_P1_HOURS: "4", SLA_P2_HOURS: "24", SLA_P3_HOURS: "72", SLA_P4_HOURS: "168",
  });
  assert.deepEqual(baseline, { ...slaDefaults(), SLA_P1_HOURS: "8" });
  const draft = editSettings(baseline, { ORG_NAME: "North" }, baseline);
  assert.deepEqual(settingsPayload(baseline, draft), { ORG_NAME: "North" });
});

test("edited SLA targets accept whole hours in range and leave untouched legacy settings alone", () => {
  for (const { key } of slaTargets) {
    const baseline = { [key]: "800" };
    assert.deepEqual(slaErrors(baseline, { ...baseline, ORG_NAME: "West" }), {});
    for (let n = -1; n <= 721; n++) {
      const draft = { [key]: String(n) };
      assert.equal(Boolean(slaErrors(baseline, draft)[key]), n < 1 || n > 720);
      if (n >= 1 && n <= 720) assert.deepEqual(settingsPayload(baseline, draft), draft);
    }
    for (const edit of ["", " ", " 1", "****", "1.2", "1e2", "+1", "0x10", "四", "9".repeat(5000)]) {
      assert.ok(slaErrors(baseline, { [key]: edit })[key]);
    }
  }
});

test("cleared drafts remain visible and individually described for all combinations of edited targets", () => {
  const baseline = slaDefaults();
  for (let mask = 0; mask < 16; mask++) {
    const changed = slaTargets.filter((_, i) => mask & (1 << i));
    const edits = Object.fromEntries(changed.map(({ key }) => [key, ""]));
    const errors = slaErrors(baseline, edits);
    const tree = SlaTargets({ values: { ...baseline, ...edits }, baseline, errors });
    const inputs = descendants(tree, "input");
    const labels = descendants(tree, "label");
    const notes = descendants(tree, "p");
    const actions = descendants(tree, "button").map(button => button.props["aria-label"]);
    assert.deepEqual(actions, changed.map(field => `Undo ${field.label} change`));
    assert.equal(inputs.length, 4);
    for (const [i, { props }] of inputs.entries()) {
      const { key } = slaTargets[i];
      assert.equal(props.id, labels[i].props.htmlFor);
      assert.equal(props.value, edits[key] ?? baseline[key]);
      assert.equal(props.inputMode, "numeric");
      assert.equal(Boolean(props["aria-invalid"]), Boolean(errors[key]));
      assert.equal(props["aria-describedby"], notes[i].props.id);
    }
  }
});

test("a save response preserves a later clear or a return to the previous default", () => {
  const baseline = slaDefaults();
  for (const { key } of slaTargets) {
    const submitted = { [key]: "12" };
    for (const next of ["", baseline[key], "17"]) {
      const draft = editSettings(baseline, submitted, { [key]: next }, submitted);
      const remaining = remainingSettings(draft, submitted);
      assert.deepEqual(remaining, { [key]: next });
      assert.equal(Boolean(slaErrors(submitted, remaining)[key]), !next);
    }
  }
});
