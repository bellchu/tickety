const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const email = loadPureTs("email-settings.ts");
const { emailDefaults, emailErrors, emailLimits } = email;
const { settingsReview } = loadPureTs("settings-navigation.ts");
const { editSettings, remainingSettings, settingsPayload } = loadPureTs("settings-draft.ts");
const { EmailLimits } = loadComponentTs("settings/EmailLimits.tsx", {
  "@/lib/email-settings": email,
  "@/components/ui/Button": { IconButton: "button" },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { Undo2: "icon" },
});

test("empty server limits inherit delivery defaults without entering the update", () => {
  const baseline = emailDefaults({ EMAIL_SENDS_PER_MINUTE: "", EMAIL_RECIPIENTS_PER_DAY: "800" });
  assert.deepEqual(emailDefaults(), { EMAIL_SENDS_PER_MINUTE: "5", EMAIL_RECIPIENTS_PER_DAY: "500" });
  assert.deepEqual(baseline, { EMAIL_SENDS_PER_MINUTE: "5", EMAIL_RECIPIENTS_PER_DAY: "800" });
  const edits = editSettings(baseline, { SENDGRID_REPLY_TO_EMAIL: "" }, baseline);
  assert.deepEqual(settingsPayload(baseline, edits), { SENDGRID_REPLY_TO_EMAIL: "" });
});

test("only changed limits require whole numbers within the API bounds", () => {
  for (const [key, max] of [["EMAIL_SENDS_PER_MINUTE", 60], ["EMAIL_RECIPIENTS_PER_DAY", 10000]]) {
    const baseline = { [key]: "legacy" };
    assert.deepEqual(emailErrors(baseline, { ...baseline, ORG_NAME: "North" }), {});
    for (let i = -1; i <= max + 1; i++) {
      const edits = { [key]: String(i) };
      assert.equal(Boolean(emailErrors(baseline, edits)[key]), i < 1 || i > max);
      if (i >= 1 && i <= max) assert.deepEqual(settingsPayload(baseline, edits), edits);
    }
    for (const value of ["", " ", "1.0", "1.5", "****", "1e1", "1 ", "+2", "0x10", "0".repeat(5000) + "1"]) {
      assert.ok(emailErrors(baseline, { [key]: value })[key]);
    }
  }
});

test("cleared limits stay blank with linked errors, undo actions and a review path in display order", () => {
  const baseline = emailDefaults();
  for (let mask = 0; mask < 4; mask++) {
    const fields = emailLimits.filter((_, index) => mask & (1 << index));
    const draft = Object.fromEntries(fields.map(({ key }) => [key, ""]));
    const errors = emailErrors(baseline, draft);
    const review = settingsReview("settings-email", emailLimits, errors);
    assert.deepEqual(review, fields.length ? {
      hash: "#settings-email", tab: "email", target: "settings-" + fields[0].key, message: "Review " + fields[0].label,
    } : undefined);
    const tree = EmailLimits({ values: { ...baseline, ...draft }, baseline, errors });
    const labels = descendants(tree, "label");
    const notes = descendants(tree, "p");
    const inputs = descendants(tree, "input");
    assert.equal(inputs.length, 2);
    for (const [index, { props }] of inputs.entries()) {
      const key = emailLimits[index].key;
      assert.equal(props.id, labels[index].props.htmlFor);
      assert.equal(props.inputMode, "numeric");
      assert.equal(props.value, draft[key] ?? baseline[key]);
      assert.equal(Boolean(props["aria-invalid"]), Boolean(errors[key]));
      assert.equal(props["aria-describedby"], notes[index].props.id);
    }
    assert.deepEqual(descendants(tree, "button").map(b => b.props["aria-label"]), fields.map(f => "Undo " + f.label + " change"));
  }
});

test("a later clear or undo during submission survives the response", () => {
  const baseline = emailDefaults();
  for (const { key } of emailLimits) {
    const sent = { [key]: "12" };
    for (const value of ["", "1", baseline[key]]) {
      const edits = editSettings(baseline, sent, { [key]: value }, sent);
      const remaining = remainingSettings(edits, sent);
      assert.deepEqual(remaining, { [key]: value });
      assert.equal(Boolean(emailErrors(sent, remaining)[key]), !value);
    }
  }
});
