const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { MutationObserver, QueryClient } = require("@tanstack/react-query");
const { editSettings, pendingSettings, remainingSettings, settingsPayload, settingsSaveKey } = loadPureTs("settings-draft.ts");
const { SettingsSaveBar } = loadComponentTs("settings/SettingsSaveBar.tsx", {
  react: { useRef: current => ({ current }) },
  "@/lib/utils": { cn: (...classes) => classes.join(" ") },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { CheckCircle2: "check", AlertCircle: "error", Save: "save" },
  "@/components/ui/Button": { Button: "button" },
});

test("a response acknowledges only submitted values, even if the next edit reverts a field", () => {
  const values = ["first", "second", "third", "李", "📨"];
  for (const original of values) {
    for (const submitted of values) {
      if (original === submitted) continue;
      for (const latest of values) {
        for (const other of values) {
          const baseline = { ORG_NAME: original, SENDGRID_FROM_NAME: original };
          const draft = editSettings(baseline, {}, { ORG_NAME: submitted });
          const pending = settingsPayload(baseline, draft);
          const edits = editSettings(baseline, draft, { ORG_NAME: latest, SENDGRID_FROM_NAME: other }, pending);
          const remaining = remainingSettings(edits, pending);
          const result = { ...baseline, ...pending };
          assert.deepEqual({ ...result, ...remaining }, { ORG_NAME: latest, SENDGRID_FROM_NAME: other });
          assert.deepEqual(settingsPayload(result, remaining), {
            ...(latest !== submitted ? { ORG_NAME: latest } : {}),
            ...(other !== original ? { SENDGRID_FROM_NAME: other } : {}),
          });
          assert.deepEqual(pending, { ORG_NAME: submitted });
          assert.deepEqual(draft, pending);
        }
      }
    }
  }
});

test("credentials, deployment settings and empty fields stay out of patches unless clearable", () => {
  const baseline = { SENDGRID_API_KEY: "****", SENDGRID_FROM_NAME: "Casey", SSO_CLIENT_SECRET: "****" };
  const edits = {
    DATABASE_URL: "ignored", APP_MODE: "demo", SENDGRID_API_KEY: "abcd****", SSO_CLIENT_SECRET: "",
    SSO_ALLOWED_DOMAINS: "", SENDGRID_REPLY_TO_EMAIL: "", SENDGRID_FROM_NAME: "Casey", ORG_NAME: "   ",
  };
  assert.deepEqual(settingsPayload(baseline, edits), { SSO_ALLOWED_DOMAINS: "", SENDGRID_REPLY_TO_EMAIL: "" });
  const submitted = settingsPayload(baseline, { SENDGRID_API_KEY: "replacement" });
  assert.deepEqual(submitted, { SENDGRID_API_KEY: "replacement" });
  assert.deepEqual(remainingSettings(submitted, submitted), {});
  assert.deepEqual(editSettings(baseline, submitted, { SENDGRID_API_KEY: "****" }), {});
});

test("a refresh updates untouched values without resetting local edits or sending stale fields", () => {
  const first = { ORG_NAME: "Example", ORG_LOGO_URL: "first" };
  const current = { ...first, ORG_LOGO_URL: "new" };
  const draft = editSettings(first, {}, { ORG_NAME: "New name", ORG_LOGO_URL: "first" });
  assert.deepEqual({ ...current, ...draft }, { ORG_NAME: "New name", ORG_LOGO_URL: "new" });
  assert.deepEqual(settingsPayload(current, draft), { ORG_NAME: "New name" });
  assert.deepEqual(editSettings(current, draft, { ORG_NAME: "Example" }), {});
});

test("save bar exposes failure and recovery separately from its actions", () => {
  assert.equal(SettingsSaveBar({}), null);
  for (const props of [
    { dirty: true, canSave: true },
    { dirty: true, canSave: false },
    { dirty: true, canSave: true, saved: true },
    { dirty: true, canSave: true, error: "Cannot save" },
    { pending: true },
    { saved: true },
  ]) {
    const bar = SettingsSaveBar(props);
    const buttons = descendants(bar, "button");
    const done = props.saved && !props.dirty;
    assert.equal(buttons[0].props.children, done ? "Dismiss" : "Discard");
    assert.equal(buttons[0].props.disabled, props.pending);
    if (done) assert.equal(buttons.length, 1);
    else {
      assert.equal(buttons[1].props.disabled, !props.canSave);
      assert.equal(buttons[1].props.pending, props.pending);
      assert.equal(buttons[1].props.children, props.error ? "Retry save" : "Save Changes");
    }
    if (props.error) assert.equal(descendants(bar, "div")[0].props.role, "alert");
    else {
      const message = descendants(bar, "p")[0].props;
      assert.equal(message.role, "status");
      assert.equal(message.children.includes("Changes saved"), Boolean(done));
    }
  }
});

test("a synchronous revert sees the outgoing values before the pending render", async () => {
  const client = new QueryClient();
  const gate = Promise.withResolvers();
  const observer = new MutationObserver(client, { mutationKey: settingsSaveKey, mutationFn: () => gate.promise });
  const baseline = { ORG_NAME: "Original" };
  const outgoing = { ORG_NAME: "Next" };
  const request = observer.mutate(outgoing);
  const pending = pendingSettings(client);
  assert.deepEqual(pending, outgoing);
  const reverted = editSettings(baseline, outgoing, baseline, pending);
  assert.deepEqual(remainingSettings(reverted, outgoing), baseline);
  gate.resolve(outgoing);
  await request;
  assert.equal(pendingSettings(client), undefined);
  client.clear();
});
