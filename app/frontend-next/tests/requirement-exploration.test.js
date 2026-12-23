const assert = require("node:assert/strict");
const test = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadPureTs, loadComponentTs } = require("./helpers/load-pure-ts");
const { descendants } = require("./helpers/react-tree");

function harness() {
  const state = [];
  const events = [];
  let cursor;
  let release;
  const request = new Promise(resolve => { release = resolve; });
  const { useEvidenceExploration, ExplorationPanel } = loadComponentTs("requirements/ExplorationPanel.tsx", {
    react: {
      useRef: current => state[cursor++] ??= { current },
      useState: initial => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], value => { state[index] = value; }];
      },
    },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/components/ui": { Button: "button" },
    "@/lib/api": { api: { gatherRequirements: async (...args) => {
      events.push(args);
      const response = await request;
      if (response instanceof Error) throw response;
      return response;
    } } },
    "@/lib/requirement-errors": loadPureTs("requirement-errors.ts"),
    "./fields": { panelStyle: "panel", controlScrollMargins: "margins" },
  });
  function ExplorationHarness() {
    cursor = 0;
    return useEvidenceExploration("w");
  }
  const target = name => ({
    isConnected: true, disabled: false,
    focus: () => events.push(name),
    scrollIntoView: ({ block }) => events.push(block),
  });
  return { events, release, render: ExplorationHarness, target, ExplorationPanel };
}

const candidate = { title: "Confirm owner", action: "Check the request", evidence_quote: "An exact quote", assumptions: ["One owner"], acceptance_criteria: ["Line one\nLine two"] };
const result = { source_id: "s", model: "Fixture", candidates: [candidate], questions: ["Who confirms?"], discarded_candidates: 1 };

test("whole source and passage requests focus once and return to the opener or the evidence filter", async () => {
  for (const excerpt of [undefined, "An exact quote"]) {
    for (const failed of [false, true]) {
      for (const origin of ["available", "removed", "disabled", "editor"]) {
        const { events, release, render, target } = harness();
        const trigger = target("trigger");
        const heading = target("heading");
        const initial = render();
        initial.searchRef.current = target("search");
        const operation = initial.explore("s", trigger, excerpt);
        const active = render();
        active.headingRef(heading);
        assert.equal(active.pending, excerpt ? "passage" : "gather-s");
        active.close(true);
        await active.explore("other", target("other"));
        assert.equal(render().exploration.state, "loading");
        release(failed ? new Error("ai_unavailable") : result);
        await operation;
        const finished = render();
        finished.headingRef(heading);
        assert.equal(finished.pending, "");
        assert.equal(finished.exploration.state, failed ? "error" : "ready");
        if (failed) assert.match(finished.exploration.message, /AI is unavailable/);
        else assert.equal(finished.exploration.result, result);
        assert.deepEqual(events, [["w", "s", excerpt], "heading", "start"]);
        trigger.disabled = origin === "disabled";
        trigger.isConnected = origin !== "removed";
        finished.close(origin !== "editor");
        assert.equal(render().exploration, null);
        assert.equal(render().opener.current, null);
        assert.deepEqual(events.slice(3), origin === "editor" ? [] : [origin === "available" ? "trigger" : "search", "center"]);
      }
    }
  }
});

test("suggestion totals, scope and discarded evidence stay visible across empty and multi-draft results", () => {
  const { ExplorationPanel } = harness();
  for (const count of [0, 1, 8]) {
    for (const passage of [true, false]) {
      for (const busy of [true, false]) {
        const candidates = Array.from({ length: count }, (_, index) => ({ ...candidate, title: "Candidate " + index }));
        const questions = candidates.map(item => "Confirm " + item.title + "?");
        const selected = [];
        const panel = ExplorationPanel({
          exploration: { state: "ready", passage, result: { ...result, candidates, questions, source_truncated: !passage } },
          sourceTitle: "Interview", busy, onReview: item => selected.push(item), onQuestion: question => selected.push(question),
        });
        const html = renderToStaticMarkup(panel);
        assert.match(html, new RegExp(count + " draft" + (count === 1 ? "" : "s") + " · " + count + " question" + (count === 1 ? "" : "s") + "<"));
        assert.match(html, /1 suggestion was excluded/);
        assert.match(html, passage ? /only your selected passage/ : /Only part of this source/);
        assert.equal(html.includes("No verifiable requirements"), !count);
        const actions = descendants(panel, "button").slice(1);
        assert.equal(actions.length, 2 * count);
        for (const button of actions) {
          assert.equal(button.props.disabled, busy);
          assert.ok(button.props["aria-label"].startsWith(button.props.children + " · "));
          if (!busy) button.props.onClick();
        }
        assert.deepEqual(selected, busy ? [] : [...questions, ...candidates]);
      }
    }
  }
});

test("loading has no actions and failures expose a return path without resending", () => {
  const { ExplorationPanel } = harness();
  for (const state of ["loading", "error"]) {
    let dismissed = 0;
    const panel = ExplorationPanel({
      exploration: { state, message: "Provider not configured" }, sourceTitle: "Interview", onDismiss: () => dismissed++,
    });
    const buttons = descendants(panel, "button");
    assert.equal(descendants(panel, "h2")[0].props.tabIndex, -1);
    assert.equal(buttons.length, state === "loading" ? 0 : 1);
    if (state === "error") {
      assert.equal(descendants(panel, "p").find(p => p.props.role === "alert").props.children, "Provider not configured");
      buttons[0].props.onClick();
      assert.equal(dismissed, 1);
    }
  }
});
