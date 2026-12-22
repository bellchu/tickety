const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadPureTs } = require("./helpers/load-pure-ts");
const { configColorClass, ticketOption, initialOption, optionColors } = loadPureTs("ticket-option.ts");
const creator = fs.readFileSync(path.join(__dirname, "..", "components/settings/TicketOptionCreator.tsx"), "utf8");
const options = [{ name: "Waiting", sort_order: 7 }, { name: "Other", sort_order: 1 }];
const valid = { ...initialOption, name: "  P_1-A  ", label: " Test " };
const settings = fs.readFileSync(path.join(__dirname, "..", "app", "settings", "page.tsx"), "utf8");

test("ticket taxonomy controls inherit verified administrator access and fail closed", () => {
  assert.match(settings, /<StatusConfigSection canManage=\{canAccessSettings\} \/>/);
  assert.match(settings, /<PriorityConfigSection canManage=\{canAccessSettings\} \/>/);
  assert.ok((settings.match(/enabled: canManage/g) || []).length >= 2);
  assert.ok((settings.match(/!canManage \|\| \[[^\]]+\]\.some\(isConfigurationAccessError\)/g) || []).length >= 2);
  assert.match(settings, /Status configuration access could not be verified/);
  assert.match(settings, /Priority configuration access could not be verified/);
});

test("status lifecycle is mutually exclusive and color choices are bounded", () => {
  assert.deepEqual(optionColors.map(color => color.value), ["slate", "blue", "amber", "red", "moss", "clay"]);
  assert.equal(configColorClass("emerald"), "bg-emerald-500");
  assert.equal(configColorClass("unknown"), configColorClass("slate"));
  assert.match(creator, /name="status-lifecycle"/);
  for (const { value: color } of optionColors) {
    for (const lifecycle of ["open", "terminal"]) {
      const result = ticketOption("status", { ...valid, color, lifecycle }, options);
      assert.deepEqual(result.payload, {
        name: "P_1-A", label: "Test", color, sort_order: 8,
        is_open: lifecycle === "open", is_terminal: lifecycle === "terminal",
      });
    }
  }
});

test("internal values and Unicode labels match the settings API bounds", () => {
  for (const [kind, maximum] of [["status", 100], ["priority", 32]]) {
    for (let length = 0; length <= 101; length++) {
      const name = "a".repeat(length);
      assert.equal(Boolean(ticketOption(kind, { ...valid, name }, options).payload), length > 0 && length <= maximum);
      for (const unit of ["a", "数", "📨"]) {
        const label = unit.repeat(length);
        assert.equal(Boolean(ticketOption(kind, { ...valid, label }, options).payload), length > 0 && length <= 100);
      }
    }
    for (const name of [" ", "_first", "-first", "not.ok", "x/", " WAITING ", "🖊"]) {
      const result = ticketOption(kind, { ...valid, name }, options);
      assert.ok(result.errors.name);
      assert.equal(result.payload, null);
    }
    assert.ok(ticketOption(kind, { ...valid, label: "a\0b" }, options).errors.label);
    assert.equal(ticketOption(kind, valid, []).payload.sort_order, 0);
    assert.equal(ticketOption(kind, valid, [{ name: "x", sort_order: 9999 }]).payload.sort_order, 10000);
    assert.ok(ticketOption(kind, valid, [{ name: "x", sort_order: 10000 }]).errors.order);
  }
});

test("priority hours are optional and invalid numeric drafts never become a global SLA", () => {
  assert.match(creator, /Lower values rank as more urgent/);
  assert.deepEqual(ticketOption("priority", valid, options).payload, {
    name: "P_1-A", label: "Test", color: "slate", sla_hours: null, weight: 10, sort_order: 8,
  });
  for (const [key, maximum] of [["slaHours", 8760], ["weight", 1000]]) {
    for (let value = 0; value <= maximum + 1; value++) {
      const result = ticketOption("priority", { ...valid, [key]: String(value) }, options);
      assert.equal(Boolean(result.payload), value >= 1 && value <= maximum);
      if (result.payload) assert.equal(result.payload[key === "weight" ? "weight" : "sla_hours"], value);
    }
    for (const value of ["-1", "1.2", "1e2", "+", "0x10", "1 2"]) {
      const result = ticketOption("priority", { ...valid, [key]: value }, options);
      assert.ok(result.errors[key]);
      assert.equal(result.payload, null);
    }
  }
  assert.ok(ticketOption("priority", { ...valid, weight: "" }, options).errors.weight);
});

test("taxonomy requests expose loading, retry, empty, mutation error, and confirmed deletion states", () => {
  for (const marker of [
    "Loading ticket statuses",
    "Ticket statuses could not be loaded",
    "No local ticket statuses configured",
    "Status could not be removed",
    "Loading ticket priorities",
    "Ticket priorities could not be loaded",
    "No local ticket priorities configured",
    "Priority could not be removed",
  ]) {
    assert.match(settings, new RegExp(marker));
  }
  assert.match(settings, /title="Remove ticket status\?"/);
  assert.match(settings, /title="Remove ticket priority\?"/);
  assert.match(settings, /aria-label=\{`Remove status \$\{status\.label\}`\}/);
  assert.match(settings, /aria-label=\{`Remove priority \$\{priority\.label\}`\}/);
  assert.match(creator, /grid grid-cols-1 gap-4 sm:grid-cols-2/);
  assert.match(creator, /Couldn’t confirm the new/);
  assert.match(creator, /error.status === 409/);
  assert.match(creator, /initialFocusRef=\{nameRef\}/);
  assert.match(creator, /returnFocusRef=\{trigger\}/);
});
