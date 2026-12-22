const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const email = loadPureTs("email-settings.ts");
const { emailDefaults, emailErrors, emailLimits } = email;
const { settingsReview } = loadPureTs("settings-navigation.ts");
const { editSettings, remainingSettings, settingsPayload } = loadPureTs("settings-draft.ts");
const { EmailFields } = loadComponentTs("settings/EmailFields.tsx", {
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
    const tree = EmailFields({ fields: emailLimits, values: { ...baseline, ...draft }, baseline, errors });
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

test("sender and reply-to edits follow the single mailbox rules and domain boundaries", () => {
  for (const key of ["SENDGRID_FROM_EMAIL", "SENDGRID_REPLY_TO_EMAIL"]) {
    const baseline = { [key]: "old@legacy" };
    assert.deepEqual(emailErrors(baseline, { ...baseline, EMAIL_SENDS_PER_MINUTE: "6" }), {});
    for (const value of ["Support+eu@ex-ample.com", "a@b.co.uk", "o'hara@example.com", "a".repeat(315) + "@b.co"]) {
      assert.deepEqual(emailErrors(baseline, { [key]: value }), {});
    }
    for (const value of ["x", "a@local", "a@b.c", "a@.b.co", "a@-b.co", "a@b-.co", "a@b.22", "****@b.co",
      "a@b.co, c@d.co", "Desk <a@b.co>", "a@b@c.co", "x y@b.co", "a".repeat(316) + "@b.co"]) {
      assert.ok(emailErrors(baseline, { [key]: value })[key], value);
    }
    for (let n = 1; n <= 65; n++) {
      for (const value of ["desk@" + "a".repeat(n) + ".net", "desk@abc." + "a".repeat(n)]) {
        const invalid = n > 63 || (n === 1 && value.endsWith(".a"));
        assert.equal(Boolean(emailErrors(baseline, { [key]: value })[key]), invalid);
      }
    }
  }
});

test("only the reply-to address can be removed and a pending clear can still be undone", () => {
  const baseline = { SENDGRID_FROM_NAME: "North", SENDGRID_FROM_EMAIL: "n@example.com", SENDGRID_REPLY_TO_EMAIL: "alt@example.com" };
  const clear = { SENDGRID_REPLY_TO_EMAIL: "" };
  for (const { key } of email.senderFields) {
    assert.equal(Boolean(emailErrors(baseline, { [key]: "" })[key]), key !== "SENDGRID_REPLY_TO_EMAIL");
  }
  assert.deepEqual(settingsPayload(baseline, clear), clear);
  const undo = editSettings(baseline, clear, baseline, clear);
  assert.deepEqual(remainingSettings(undo, clear), { SENDGRID_REPLY_TO_EMAIL: baseline.SENDGRID_REPLY_TO_EMAIL });
  for (const value of ["X".repeat(100), "💡".repeat(100), "North" + " ".repeat(120) + "Desk"]) {
    assert.deepEqual(emailErrors(baseline, { SENDGRID_FROM_NAME: value }), {});
  }
  for (const value of ["X".repeat(101), " ", "a\x7fb", "x\x00", "****"]) {
    assert.ok(emailErrors(baseline, { SENDGRID_FROM_NAME: value }).SENDGRID_FROM_NAME);
  }
});

test("review order and descriptions cover every combination of sender and quota errors", () => {
  const fields = email.emailFields;
  const baseline = { ...emailDefaults(), SENDGRID_FROM_NAME: "North" };
  for (let mask = 0; mask < 32; mask++) {
    const changed = fields.filter((_, index) => mask & (1 << index));
    const draft = Object.fromEntries(changed.map(({ key }) => [key, key === "SENDGRID_FROM_NAME" ? "" : "bad"]));
    const errors = emailErrors(baseline, draft);
    assert.deepEqual(Object.keys(errors), changed.map(f => f.key));
    const review = settingsReview("settings-email", fields, errors);
    assert.equal(review?.target, changed.length ? "settings-" + changed[0].key : undefined);
    const tree = EmailFields({ fields, values: { ...baseline, ...draft }, baseline, errors });
    for (const [i, { props }] of descendants(tree, "input").entries()) {
      const { key } = fields[i];
      assert.equal(props.id, descendants(tree, "label")[i].props.htmlFor);
      assert.equal(props["aria-describedby"], descendants(tree, "p")[i].props.id);
      assert.equal(Boolean(props["aria-invalid"]), Boolean(errors[key]));
    }
  }
});

test("saved configuration status never marks a draft or stale response as configured", () => {
  for (const configured of [true, false]) {
    for (const isFetching of [true, false]) {
      const { SenderStatus } = loadComponentTs("settings/SenderStatus.tsx", {
        "@tanstack/react-query": { useQuery: () => ({ isFetching, data: { configured } }) },
        "@/lib/api": { api: {} },
        "@/lib/utils": { cn: () => "" },
        "@/components/ui/Button": { Button: "button" },
        "react/jsx-runtime": require("react/jsx-runtime"),
      });
      for (const [edited, invalid] of [[true, true], [true, false], [false, false]]) {
        const result = SenderStatus({ edited, invalid });
        assert.equal(result.props.role, "status");
        assert.equal(result.props.children === "Configured", configured && !isFetching && !edited);
      }
    }
  }
});
