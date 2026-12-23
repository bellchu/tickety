const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadPureTs, loadComponentTs } = require('./helpers/load-pure-ts');
const { descendants } = require('./helpers/react-tree');
class APIError extends Error {
  constructor(status) {
    super('Revision changed');
    this.status = status;
  }
}
const dependencies = {
  react: React,
  '@/lib/api': { APIError },
  '@/lib/requirement-errors': loadPureTs('requirement-errors.ts'),
  'react/jsx-runtime': require('react/jsx-runtime'), './fields': { panelStyle: '' },
  '@/lib/requirement-review-question': loadPureTs('requirement-review-question.ts'),
  '@/lib/requirement-workspace': loadPureTs('requirement-workspace.ts'),
  '@/components/ui': { Button: ({ children, disabled }) => React.createElement('button', { disabled }, children) },
};
const { AIRequirementReview } = loadComponentTs('requirements/AIRequirementReview.tsx', dependencies);
const item = { id: 'r1', reference: 'REQ-001', revision: 2, status: 'validated', priority: 'must' };
function render(current, mode = 'story', busy = false) {
  return renderToStaticMarkup(React.createElement(AIRequirementReview, {
    assistance: { item, state: 'ready', mode, result: { mode, model: 'Configured provider', base_revision: 2, input_truncated: true,
      suggestions: { actor: 'Analyst', action: 'confirm receipt', benefit: 'track requests', assumptions: ['Confirm target'], questions: ['Who owns failures?'] } } },
    current, busy, onDismiss() {}, onQuestion() {}, onReanalyze() {}, onRefine() {},
  }));
}
test('current AI suggestions retain the human review warning and enabled draft action', () => {
  const html = render(item);
  assert.ok(html.includes('<button>Review as a new revision</button>'));
  assert.ok(html.includes('requires a new sign-off'));
  assert.ok(html.includes('covers only part of the requirement'));
  assert.ok(!html.includes('Analyze current version'));
});
test('stale and missing requirements disable both question capture and refinement', () => {
  for (const current of [{ ...item, revision: 3 }, undefined]) {
    const html = render(current);
    for (const label of ['Track question', 'Track assumption', 'Review as a new revision'])
      assert.ok(html.includes(`<button disabled="">${label}</button>`), label);
  }
  assert.ok(!render(undefined).includes('Analyze current version'));
});
test('story reanalysis requires an in-scope signed-off current version and respects pending work', () => {
  for (const current of [{ ...item, revision: 3, status: 'draft' }, { ...item, revision: 3, priority: 'wont' }])
    assert.ok(render(current).includes('<button disabled="">Analyze current version</button>'));
  assert.ok(render({ ...item, revision: 3 }).includes('<button>Analyze current version</button>'));
  assert.ok(render({ ...item, revision: 3 }, 'review', true).includes('<button disabled="">Analyze current version</button>'));
});


test('tracking a review finding preserves context, revision and affected requirement', () => {
  let tracked;
  const tree = AIRequirementReview({
    assistance: { item, state: 'ready', mode: 'review', result: { mode: 'review', model: 'Test', base_revision: 2,
      suggestions: { findings: [{ category: 'scope', finding: 'The retry owner is unclear.', question: 'Who owns retry handling?' }] } } },
    current: item, busy: false, onDismiss() {}, onReanalyze() {}, onRefine() {},
    onQuestion: (question, requirementId) => { tracked = { question, requirementId }; },
  });
  const button = descendants(tree, dependencies['@/components/ui'].Button).find(node => node.props.children === 'Track question');
  assert.equal(button.props['aria-label'], 'Track question · Who owns retry handling?');
  assert.equal(button.props.disabled, false);
  button.props.onClick();
  assert.equal(tracked.requirementId, 'r1');
  assert.equal(tracked.question, 'AI review · REQ-001 r2\nQuestion: Who owns retry handling?\n\nContext to confirm: The retry owner is unclear.');
});

function harness() {
  const states = [];
  const events = [];
  const requests = [];
  let cursor;
  const { useRequirementReview } = loadComponentTs('requirements/AIRequirementReview.tsx', {
    ...dependencies,
    react: {
      useRef: current => states[cursor++] ??= { current },
      useState: initial => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], value => { states[index] = value; }];
      },
    },
    '@/lib/api': { APIError, api: { assistRequirement(workspace, row, mode) {
      const request = Promise.withResolvers();
      requests.push({ workspace, row, mode, ...request });
      return request.promise;
    } } },
  });
  function ReviewHarness() {
    cursor = 0;
    return useRequirementReview('pilot', async () => events.push('refresh'));
  }
  const target = name => ({
    isConnected: true, disabled: false, getClientRects: () => [{}],
    focus: () => events.push(name), scrollIntoView: ({ block }) => events.push(block),
  });
  return { render: ReviewHarness, target, events, requests };
}

test('a request focuses once, gates work, and restores only visible review and wording triggers', async () => {
  for (const mode of ['review', 'story']) {
    for (const origin of ['available', 'removed', 'disabled', 'collapsed', 'editor']) {
      for (const failed of [true, false]) {
        const { render, target, requests, events } = harness();
        const opener = target('origin');
        const search = target('search');
        const task = render().analyze(item, mode, opener);
        const waiting = render();
        const heading = target('heading');
        waiting.headingRef(heading);
        assert.equal(waiting.pending, mode === 'review' ? 'review-r1' : 'refine-r1');
        waiting.close(search);
        await waiting.analyze(item, mode, opener);
        assert.equal(requests.length, 1);
        assert.equal(render().review.state, 'loading');
        assert.equal(requests[0].workspace, 'pilot');
        assert.equal(requests[0].mode, mode);
        if (failed) requests[0].reject(new Error('ai_unavailable'));
        else requests[0].resolve({ base_revision: 2, mode, suggestions: {} });
        await task;
        const finished = render();
        finished.headingRef(heading);
        assert.equal(finished.pending, '');
        assert.equal(finished.review.state, failed ? 'error' : 'ready');
        const panel = AIRequirementReview({ assistance: finished.review, current: item, busy: false });
        assert.equal(descendants(panel, 'h2')[0].props.tabIndex, -1);
        if (failed) assert.match(descendants(panel, 'p').find(p => p.props.role === 'alert').props.children, /AI is unavailable/);
        assert.deepEqual(events, ['heading', 'start']);
        opener.disabled = origin === 'disabled';
        opener.isConnected = origin !== 'removed';
        if (origin === 'collapsed') opener.getClientRects = () => [];
        finished.close(origin === 'editor' ? null : search);
        assert.equal(render().review, null);
        assert.equal(render().opener.current, null);
        assert.deepEqual(events.slice(2), origin === 'editor' ? [] : [origin === 'available' ? 'origin' : 'search', 'center']);
      }
    }
  }
});

test('conflict refresh and failed reanalysis keep the old revision read-only until a new result arrives', async () => {
  const { render, target, requests, events } = harness();
  const first = render().analyze(item, 'story', target('original'));
  const old = { mode: 'story', base_revision: 2, suggestions: { assumptions: ['Confirm ownership'] } };
  requests[0].resolve(old);
  await first;
  const updated = { ...item, revision: 3 };
  const second = render().analyze(updated, 'story');
  render().headingRef(target('retry'));
  requests[1].reject(new APIError(409));
  await second;
  assert.equal(render().review.result, old);
  assert.equal(render().review.item, item);
  const panel = AIRequirementReview({ assistance: render().review, current: updated, busy: false });
  const buttons = descendants(panel, dependencies['@/components/ui'].Button);
  assert.equal(buttons.find(b => b.props.children === 'Track assumption').props.disabled, true);
  assert.equal(buttons.find(b => b.props.children === 'Analyze current version').props.disabled, false);
  const third = render().analyze(updated, 'story');
  render().headingRef(target('updated'));
  assert.equal(requests[2].row.revision, 3);
  requests[2].resolve({ ...old, base_revision: 3 });
  await third;
  assert.equal(render().review.item, updated);
  assert.equal(render().review.result.base_revision, 3);
  render().close(target('search'));
  assert.deepEqual(events, ['retry', 'start', 'refresh', 'updated', 'start', 'original', 'center']);
});
