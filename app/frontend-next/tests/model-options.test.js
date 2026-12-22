const { loadPureTs } = require("./helpers/load-pure-ts");
const assert = require("node:assert/strict");
const test = require("node:test");


const { filterModelOptions } = loadPureTs("model-options.ts");

const models = [
  { id: "foundry/DeepSeek-V4-Flash", label: "DeepSeek V4 Flash" },
  { id: "foundry/gpt-5.4", label: "GPT 5.4" },
  { id: "custom/deployment-east", label: "Support assistant" },
];

test("blank model searches preserve every available option", () => {
  assert.deepEqual(filterModelOptions(models, "   "), models);
});

test("model searches match labels case-insensitively", () => {
  assert.deepEqual(filterModelOptions(models, "deepseek"), [models[0]]);
  assert.deepEqual(filterModelOptions(models, "GPT 5.4"), [models[1]]);
});

test("model searches match provider and deployment IDs", () => {
  assert.deepEqual(filterModelOptions(models, "  DEPLOYMENT-EAST  "), [models[2]]);
  assert.deepEqual(filterModelOptions(models, "foundry/"), [models[0], models[1]]);
});

test("model searches return no options for an unknown model", () => {
  assert.deepEqual(filterModelOptions(models, "not-a-model"), []);
});

const { MODEL_PROVIDERS, modelProviderId, switchModelProvider, validModelId } = loadPureTs("model-options.ts");

test("a draft model prefix takes precedence over either saved provider", () => {
  for (const saved of MODEL_PROVIDERS) {
    assert.equal(modelProviderId("", saved), saved);
    for (const selected of MODEL_PROVIDERS) {
      for (const name of ["", "east", "app:v1", "a/b.v2"]) {
        assert.equal(modelProviderId(` ${selected}/${name} `, saved), selected);
      }
    }
  }
});

test("provider round trips retain saved and edited models even when a catalog is empty", () => {
  for (const original of MODEL_PROVIDERS) {
    const alternate = MODEL_PROVIDERS.find(id => id !== original);
    for (const count of [0, 1, 3]) {
      const options = Array.from({ length: count }, (_, index) => ({ id: `${alternate}/${index}` }));
      for (const value of ["", `${original}/unlisted`, `${original}/`]) {
        const next = switchModelProvider({}, original, value, alternate, options);
        assert.equal(next.model, count ? `${alternate}/0` : `${alternate}/`);
        assert.equal(next.choices.selected, alternate);
        const edit = `${alternate}/user-edit`;
        const back = switchModelProvider(next.choices, alternate, edit, original, []);
        assert.equal(back.model, value);
        const again = switchModelProvider(back.choices, original, value, alternate, options);
        assert.equal(again.model, edit);
        assert.deepEqual(next.choices.models, { [original]: value });
      }
    }
  }
});

test("model IDs match the API provider prefixes, alphabet and 200 character limit", () => {
  for (const provider of MODEL_PROVIDERS) {
    const prefix = `${provider}/`;
    const longest = prefix.padEnd(200, "a");
    for (const valid of [longest, ` ${prefix}a-B_0.1/app:v2 `]) assert.equal(validModelId(valid), true);
    for (const invalid of [prefix, prefix + " ", prefix + "<model-id>", prefix + "a b", longest + "a"]) {
      assert.equal(validModelId(invalid), false);
    }
  }
  for (const invalid of ["", "model", "other/app", "customized/app"]) assert.equal(validModelId(invalid), false);
});
