const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { configColorClass, ticketOption, initialOption, optionColors } = loadPureTs("ticket-option.ts");
const { descendants } = require("./helpers/react-tree");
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
    "No local ticket statuses configured",
    "No local ticket priorities configured",
    "Ticket statuses could not be loaded",
    "Loading ticket priorities",
    "Ticket priorities could not be loaded",
  ]) {
    assert.match(settings, new RegExp(marker));
  }
  assert.match(creator, /grid grid-cols-1 gap-4 sm:grid-cols-2/);
  assert.match(creator, /Couldn’t confirm the new/);
  assert.match(creator, /error.status === 409/);
  assert.match(creator, /initialFocusRef=\{nameRef\}/);
  assert.match(creator, /returnFocusRef=\{returnFocusRef\}/);
});

function listFixture(kind, remove, latest) {
  const state = [];
  let index;
  const reads = [];
  const { TicketOptionList, useOptionRemoval } = loadComponentTs("settings/TicketOptionList.tsx", {
    react: {
      useRef: current => ({ current }),
      useState: initial => {
        const slot = index++;
        return [state[slot] ?? initial, value => { state[slot] = value; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": require("lucide-react"),
    "@tanstack/react-query": {
      useMutation: options => ({ mutateAsync: options.mutationFn, reset() {} }),
      useQueryClient: () => ({
        invalidateQueries: ({ queryKey }) => { reads.push(queryKey); },
        getQueryData: () => latest,
      }),
    },
    "@/lib/api": { APIError: Error, api: kind === "status" ? { deleteStatusConfig: remove } : { deletePriorityConfig: remove } },
    "@/lib/ticket-option": { configColorClass },
    "@/lib/utils": { cn: require("clsx").clsx },
    "@/components/ui": { Button: "button", IconButton: "icon", ConfirmDialog: "confirm" },
    "./TicketOptionCreator": { OptionDialog: "dialog" },
  });
  function List({ items }) {
    const removal = useOptionRemoval(kind);
    return require("react").createElement(TicketOptionList, { items, creation: { kind }, removal, emptyTitle: "No choices", emptyDescription: "Import available" });
  }
  return {
    reads,
    render(items) {
      index = 0;
      const list = List({ items });
      const tree = list.type(list.props);
      return {
        removal: list.props.removal,
        buttons: descendants(tree, "icon").map(node => node.props),
        confirm: descendants(tree, "confirm")[0].props,
        messages: descendants(tree, "p").map(node => node.props.children),
      };
    },
  };
}

test("choices sharing a label identify the selected key and require confirmation for exactly one id", async () => {
  const items = [{ id: 4, name: "early", label: "Shared" }, { id: 1, name: "late", label: "Shared" }];
  for (const kind of ["status", "priority"]) {
    for (const [index, item] of items.entries()) {
      const writes = [];
      const { render, reads } = listFixture(kind, id => writes.push(id));
      const button = render(items).buttons[index];
      assert.equal(button["aria-label"], `Remove ${kind} Shared (${item.name})`);
      button.onClick({ currentTarget: {} });
      const { confirm } = render(items);
      assert.ok(confirm.open && confirm.destructive);
      assert.equal(confirm.title, `Remove ticket ${kind}?`);
      assert.equal(descendants(confirm.description, "strong")[0].props.children, item.label);
      assert.ok(descendants(confirm.description, "span").some(node => node.props.children === item.name));
      assert.match(confirm.failureMessage, /Try again/);
      confirm.onOpenChange(false);
      assert.equal(render(items).confirm.open, false);
      assert.deepEqual(writes, []);
      button.onClick({ currentTarget: {} });
      await render(items).confirm.onConfirm();
      assert.deepEqual(writes, [item.id]);
      assert.deepEqual(reads, [[kind + "-config"]]);
      assert.equal(render(items).confirm.open, false);
      assert.deepEqual(render([]).messages.slice(-2), ["No choices", "Import available"]);
    }
  }
});

test("removed or changed choices cannot be deleted from an outdated confirmation", async () => {
  const original = { id: 2, name: "key", label: "Label" };
  for (const change of [null, { id: 8 }, { name: "replaced" }, { label: "renamed" }]) {
    const { render } = listFixture("status", () => assert.fail("Unexpected delete"));
    render([original]).buttons[0].onClick({ currentTarget: {} });
    await render(change ? [{ ...original, ...change }] : []).confirm.onConfirm();
    assert.equal(render([]).confirm.open, false);
    assert.ok(render([]).messages.some(value => typeof value === "string" && value.includes("list changed")));
  }
});

test("uncertain deletes reconcile against a fresh list without repeating a write or bypassing denied access", async () => {
  const item = { id: 7, name: "urgent", label: "Urgent" };
  for (const status of [401, 403, 404, 503]) {
    for (const latest of [undefined, [], [item]]) {
      const writes = [];
      const failure = Object.assign(new Error("delete failed"), { status });
      const { reads, render } = listFixture("priority", id => { writes.push(id); throw failure; }, latest);
      const { removal } = render([item]);
      const denied = [401, 403].includes(status);
      if (denied || !latest || latest.length) await assert.rejects(removal.mutateAsync(item), failure);
      else assert.equal(await removal.mutateAsync(item), "absent");
      assert.deepEqual(reads, denied ? [] : [["priority-config"]]);
      assert.deepEqual(writes, [7]);
    }
  }
});
