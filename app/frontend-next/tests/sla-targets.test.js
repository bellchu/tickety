const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const targets = loadPureTs("sla-targets.ts");
const { slaDefaults, slaErrors, slaTargets } = targets;
const { editSettings, settingsPayload, remainingSettings } = loadPureTs("settings-draft.ts");
function renderTargets(props, query = { isSuccess: true, data: [] }) {
  const { SlaTargets } = loadComponentTs("settings/SlaTargets.tsx", {
    "@tanstack/react-query": { useQuery: () => query },
    "@/lib/api": { api: {} },
    "@/lib/sla-targets": targets,
    "@/components/ui": { IconButton: "button", Alert: "alert", Button: "button" },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": { Undo2: "icon" },
  });
  return SlaTargets(props);
}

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
    const tree = renderTargets({ values: { ...baseline, ...edits }, baseline, errors });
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

test("priority overrides use the internal name and preserve the full workspace range", () => {
  for (const { priority } of slaTargets) {
    for (const name of [priority, priority.toLowerCase(), `  ${priority}  `]) {
      for (const sla_hours of [1, 4, 720, 721, 8760]) {
        const data = [{ name: "Other", label: priority, sla_hours: 10 }, { name, sla_hours }];
        assert.equal(targets.priorityOverride(priority, data), sla_hours);
      }
    }
    for (const name of ["P", priority + "0", priority + "\t", " " + priority, "Other"]) {
      assert.equal(targets.priorityOverride(priority, [{ name, label: priority, sla_hours: 10 }]), undefined);
    }
    for (const sla_hours of [0, null, undefined]) {
      assert.equal(targets.priorityOverride(priority, [{ name: priority, sla_hours }]), undefined);
    }
  }
});

test("descriptions include local overrides alongside hints or errors without replacing editable global hours", () => {
  const baseline = slaDefaults();
  for (let mask = 0; mask < 16; mask++) {
    const data = slaTargets.map(({ priority }, i) => ({ name: priority, sla_hours: mask & (1 << i) ? 2 : null }));
    for (const values of [baseline, { ...baseline, SLA_P2_HOURS: "" }]) {
      const errors = slaErrors(baseline, values);
      const tree = renderTargets({ values, baseline, errors }, { isSuccess: true, data });
      const notes = descendants(tree, "p").map(note => note.props.id);
      for (const [i, { props }] of descendants(tree, "input").entries()) {
        const { key } = slaTargets[i];
        assert.equal(props.value, values[key]);
        const expected = [props.id + (errors[key] ? "-error" : "-hint")];
        if (data[i].sla_hours) expected.push(props.id + "-override");
        assert.equal(props["aria-describedby"], expected.join(" "));
        for (const id of expected) assert.ok(notes.includes(id));
      }
    }
  }
});

test("pending or failed priority requests never show stale override hours or discard global edits", () => {
  const baseline = slaDefaults();
  for (const isError of [true, false]) {
    const query = { isError, isLoading: !isError, data: [{ name: "P1", sla_hours: 30 }] };
    const tree = renderTargets({ values: { ...baseline, SLA_P1_HOURS: "10" }, baseline, errors: {} }, query);
    assert.equal(descendants(tree, "input")[0].props.value, "10");
    assert.equal(descendants(tree, "alert").length, Number(isError));
    assert.equal(descendants(tree, "p").some(p => p.props.id?.endsWith("override")), false);
  }
});
