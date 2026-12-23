const assert = require("node:assert/strict");
const test = require("node:test");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

class APIError extends Error {
  constructor(status) {
    super("API review failed: " + status);
    this.status = status;
  }
}

const sources = ["Interview", "Meeting notes", "Procedure"].map((title, index) => ({ id: String(index), title, kind: "document" }));
function library(save, refresh) {
  const state = [];
  const events = [];
  let cursor, pending = "";
  const { EvidenceList } = loadComponentTs("requirements/EvidenceList.tsx", {
    react: {
      useRef: current => state[cursor++] ??= { current },
      useState: initial => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], value => { state[index] = value; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "lucide-react": { Sparkles: "svg" },
    "@/components/ui": { Button: "button" },
    "@/lib/api": { api: { reviewRequirementSourceContext: save }, APIError },
    "@/lib/requirement-errors": loadPureTs("requirement-errors.ts"),
    "@/lib/date-time": { formatLocalDateTime: String },
    "./fields": { kinds: { document: "Document" } },
  });
  function render(props = {}) {
    cursor = 0;
    const tree = EvidenceList({
      workspaceId: "pilot", sources, counts: new Map(), openId: "1", children: "Passage",
      pending, onPendingChange: value => { pending = value ? "context" : ""; events.push(value); },
      onLink: id => events.push(["link", id]), onExplore: id => events.push(["explore", id]),
      onShowLinked: id => events.push(["linked", id]), onRefresh: refresh, ...props,
    });
    const buttons = descendants(tree, "button").map(node => node.props);
    return {
      cards: descendants(tree, "article"), links: descendants(tree, "a"),
      actions: name => buttons.filter(button => button.children === name),
      feedback: descendants(tree, "div").find(node => node.props.role)?.props,
    };
  }
  return { render, events };
}

test("source-specific actions keep their visible label and dispatch the correct source", () => {
  for (const ai of [false, true]) {
    for (const linked of [false, true]) {
      for (const background of [false, true]) {
        const { render, events } = library();
        const view = render({
          sources: sources.map(item => ({ ...item, context_reviewed_at: background ? "today" : null })),
          counts: new Map(sources.map(item => [item.id, linked ? 1 : 0])),
          ...(!ai && { onExplore: undefined }),
        });
        assert.equal(view.actions("Keep as background").length, !linked && !background ? 3 : 0);
        assert.equal(view.actions("Revisit source").length, background ? 3 : 0);
        assert.equal(view.actions("Explore with AI").length, ai ? 3 : 0);
        assert.equal(view.links.length, linked ? 3 : 0);
        for (const [i, card] of view.cards.entries()) {
          const { title, id } = sources[i];
          const toggle = descendants(card, "button")[0].props;
          assert.equal(toggle["aria-expanded"], id === "1");
          assert.equal(descendants(card, "div").find(n => n.props.id === toggle["aria-controls"]).props.hidden, id !== "1");
          for (const node of [...descendants(card, "button").slice(1), ...descendants(card, "a")]) {
            assert.equal(node.props["aria-label"], node.props.children + " · " + title);
          }
          for (const [button, name] of [[view.actions("Link a requirement")[i], "link"], [view.actions("Explore with AI")[i], "explore"], [view.links[i]?.props, "linked"]]) {
            if (!button) continue;
            button.onClick({ currentTarget: button });
            assert.deepEqual(events.pop(), [name, id]);
          }
        }
      }
    }
  }
});

test("review retains one focus target when a filtered source disappears and respects later user focus", async () => {
  for (const background of [false, true]) {
    for (const index of [0, 1, 2]) {
      let finish;
      const saved = new Promise(resolve => { finish = resolve; });
      const { events, render } = library((...args) => { events.push(args); return saved; }, async () => events.push("refresh"));
      const items = sources.map(item => ({ ...item, context_reviewed_at: background ? "today" : null }));
      const action = background ? "Revisit source" : "Keep as background";
      const operation = render({ sources: items }).actions(action)[index].onClick();
      const working = render({ sources: items });
      assert.ok(working.actions(action).every(item => item.disabled));
      await working.actions(action)[index].onClick();
      assert.deepEqual(events, [true, ["pilot", String(index), !background]]);
      const node = { ownerDocument: {}, focus() { events.push("focus"); this.ownerDocument.activeElement = this; }, scrollIntoView() { events.push("scroll"); } };
      working.feedback.ref(node);
      finish();
      await operation;
      const result = render({ sources: items.filter((_, i) => i !== index) });
      assert.equal(result.feedback.role, "status");
      assert.equal(result.feedback.children[0].props.children, sources[index].title);
      result.feedback.ref(node);
      node.ownerDocument.activeElement = {};
      result.feedback.ref(node);
      assert.deepEqual(events.slice(2), ["focus", "scroll", "refresh", false, "scroll"]);
    }
  }
});

test("review distinguishes failed writes from interrupted refresh and never repeats a successful write", async () => {
  for (const status of [0, 403, 409, 503]) {
    let writes = 0, reads = 0;
    const { render } = library(async () => { writes++; if (status) throw new APIError(status); }, async () => {
      reads++;
      if (!status && reads === 1) throw new Error("Refresh interrupted");
    });
    await render().actions("Keep as background")[0].onClick();
    const view = render();
    assert.equal(view.feedback.role, status ? "alert" : "status");
    assert.equal(reads, status === 409 || !status ? 1 : 0);
    if (!status) {
      assert.ok(view.actions("Keep as background")[0].disabled);
      await view.actions("Keep as background")[0].onClick();
      view.actions("Refresh evidence")[0].onClick();
      assert.equal(reads, 2);
      assert.equal(render().actions("Refresh evidence").length, 0);
    } else assert.equal(view.actions("Refresh evidence").length, 0);
    assert.equal(writes, 1);
  }
});
