const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs } = require("./helpers/load-pure-ts");
const { SETTINGS_TABS, settingsKeyboardTab, settingsTabFromHash } = loadPureTs("settings-navigation.ts");

test("each settings tab and nested link resolves to its own visible section", () => {
  const sections = [
    ...SETTINGS_TABS.map(({ hash, id }) => [hash, id]),
    ["settings-automation", "ai"],
    ["settings-ai-maintenance", "ai"],
    ["settings-categories", "workspace"],
    ["settings-notifications", "workspace"],
    ["settings-priorities", "workspace"],
    ["settings-sla", "integrations"],
    ["settings-directory", "integrations"],
  ];
  for (const [target, tab] of sections) {
    for (const prefix of ["", "#"]) {
      assert.deepEqual(settingsTabFromHash(prefix + target), { tab, target });
    }
  }
  for (const hash of ["", "#", "#unknown", "#constructor", "#__proto__", "#settings-panel-ai", "#main-content"]) {
    assert.deepEqual(settingsTabFromHash(hash), { tab: "overview", target: null });
  }
});

test("tab arrows cycle in both directions, Home and End select edges and Tab exits", () => {
  for (const [index, tab] of SETTINGS_TABS.entries()) {
    assert.equal(settingsKeyboardTab(index, "Home"), SETTINGS_TABS[0]);
    assert.equal(settingsKeyboardTab(index, "End"), SETTINGS_TABS.at(-1));
    for (const key of ["Tab", "Enter", " ", "ArrowDown", "ArrowUp"]) {
      assert.equal(settingsKeyboardTab(index, key), null);
    }
    for (const [key, step] of [["ArrowRight", 1], ["ArrowLeft", -1]]) {
      let current = index;
      for (let n = 1; n <= SETTINGS_TABS.length; n++) {
        const next = settingsKeyboardTab(current, key);
        assert.equal(next, SETTINGS_TABS.at((index + step * n) % SETTINGS_TABS.length));
        current = SETTINGS_TABS.indexOf(next);
      }
      assert.equal(SETTINGS_TABS[current], tab);
    }
  }
});
