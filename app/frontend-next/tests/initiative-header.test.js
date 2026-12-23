const assert = require("node:assert/strict");
const test = require("node:test");
const { loadComponentTs, loadPureTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

const { InitiativeHeader } = loadComponentTs("requirements/InitiativeHeader.tsx", {
  react: { useRef: current => ({ current }) },
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { ArrowLeft: "svg", Download: "svg" },
  "@/components/layout/PageLayout": { PageHeader: "header" },
  "@/components/ui": { Button: "button" },
  "@/lib/requirement-errors": loadPureTs("requirement-errors.ts"),
  "@/lib/requirement-workspace": { requirementRequestTypeLabels: { enhancement: "Enhancement" } },
});
const failure = Object.assign(new Error("private upstream message"), { status: 503 });
const saved = { workspace: { title: "Supplier onboarding", objective: "Make intake easier", request_type: "enhancement" }, requirements: [] };

function render(options) {
  const events = [];
  const tree = InitiativeHeader({
    onBack: () => events.push("back"),
    onRefresh: () => events.push("refresh"),
    deliveryReady: 0,
    ...options,
  });
  const header = descendants(tree, "header")[0].props;
  const buttons = [...descendants(tree, "button"), ...descendants(header.actions, "button")];
  const button = name => buttons.find(item => item.props.children === name)?.props;
  const title = header.title.props;
  title.ref.current = { focus: () => events.push("focus"), scrollIntoView() {} };
  return { tree, button, events, title, header };
}

test("initial loading and retry use the same title and reserve focus changes for explicit recovery", () => {
  for (const error of [null, failure, failure, null]) {
    const { title, header, events, button } = render({ error, fetching: !error });
    assert.equal(title.tabIndex, -1);
    assert.equal(title["aria-live"], "polite");
    assert.deepEqual(events, []);
    assert.equal(button("Export BRD"), undefined);
    if (error) {
      assert.equal(title.children, "Couldn’t load initiative");
      assert.doesNotMatch(header.description, /private upstream/);
      button("Retry loading initiative").onClick();
      assert.deepEqual(events, ["focus", "refresh"]);
    } else {
      assert.equal(title.children, "Loading initiative…");
      assert.equal(button("Retry loading initiative"), undefined);
    }
    button("Back to initiatives").onClick();
    assert.equal(events.at(-1), "back");
  }
  const { title, events } = render({ detail: saved });
  assert.equal(title.children, saved.workspace.title);
  assert.deepEqual(events, []);
});

test("refresh stays focusable while busy, prevents repeated requests and surfaces stale data", () => {
  for (const fetching of [false, true]) {
    for (const saving of [false, true]) {
      for (const error of [null, failure]) {
        const available = !fetching && !saving && !error;
        const { tree, button, events } = render({ detail: saved, error, fetching, saving, onExport: available ? () => {} : undefined });
        const refresh = button(fetching ? "Refreshing…" : "Refresh");
        assert.equal(Boolean(refresh.disabled), saving);
        assert.equal(Boolean(refresh["aria-busy"]), fetching);
        assert.equal(Boolean(refresh["aria-disabled"]), fetching || saving);
        assert.equal(button("Export BRD").disabled, !available);
        if (fetching || saving) assert.equal(refresh.onClick, undefined);
        else {
          refresh.onClick({ currentTarget: { scrollIntoView() {} } });
          assert.deepEqual(events, ["refresh"]);
        }
        const status = descendants(tree, "p").find(p => p.props.role === "status");
        if (fetching || error) {
          assert.equal(status.props.id, refresh["aria-describedby"]);
          assert.match(status.props.children, fetching ? /Refreshing saved work/ : /Showing previously loaded work/);
        } else assert.equal(refresh["aria-describedby"], undefined);
      }
    }
  }
});
