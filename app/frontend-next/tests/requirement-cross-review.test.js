const { descendants } = require('./helpers/react-tree');
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadComponentTs, loadPureTs } = require('./helpers/load-pure-ts');
function scenario() {
  const workspace = loadPureTs('requirement-workspace.ts');
  let scans = 0;
  const states = [];
  const events = [];
  const requests = [];
  let cursor;
  const items = Array.from({ length: 10 }, (_, index) => ({
    id: String(index), reference: 'REQ-' + String(index + 1).padStart(3, '0'),
    title: 'Project ' + index, revision: 1, quality_issues: [], acceptance_criteria: [],
  }));
  const { CrossReviewPanel } = loadComponentTs('requirements/CrossReviewPanel.tsx', {
    react: {
      useId: () => 'scope',
      useRef: current => states[cursor++] ??= { current },
      useMemo: calculate => calculate(),
      useState: initial => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], value => { states[index] = value; }];
      },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@/components/ui': { Button: 'button' },
    './fields': { Field: 'label', inputStyle: '' },
    '@/lib/requirement-review-question': loadPureTs('requirement-review-question.ts'),
    '@/lib/requirement-workspace': {
      ...workspace,
      filterRequirements(...args) {
        scans++;
        return workspace.filterRequirements(...args);
      },
    },
    '@/lib/requirement-errors': loadPureTs('requirement-errors.ts'),
    '@/lib/api': { api: { crossReviewRequirements: (workspace, ids) => {
      const request = Promise.withResolvers();
      requests.push({ workspace, ids, ...request });
      return request.promise;
    } } },
  });
  function render() {
    cursor = 0;
    const panel = CrossReviewPanel({ workspaceId: 'pilot', items, onQuestion: (...args) => events.push(args) });
    const buttons = descendants(panel, 'button');
    const inputs = descendants(panel, 'input');
    const removals = buttons.filter(button => button.props.children === 'Remove');
    const target = name => ({ focus: () => events.push(name), scrollIntoView: ({ block }) => events.push(block) });
    inputs[0]?.props.ref(target('search'));
    for (const button of removals) button.props.ref(target(button.props['aria-label']));
    for (const heading of descendants(panel, 'h4')) {
      if (typeof heading.props.ref === 'function') heading.props.ref(target(heading.props.children));
    }
    return {
      button: name => buttons.find(button => button.props.children === name)?.props,
      search: value => inputs[0].props.onChange({ target: { value } }),
      boxes: inputs.slice(1).map(input => input.props),
      remove: removals.map(button => button.props),
      submit: buttons.find(button => button.props.children === 'Review selected requirements')?.props,
      track: buttons.find(button => button.props.children === 'Track review question')?.props,
      alert: descendants(panel, 'p').find(p => p.props.role === 'alert')?.props.children,
    };
  }
  const opener = render().button('Cross-check scope');
  assert.equal(scans, 0, 'closed cross-check does not scan requirement text');
  assert.equal(opener['aria-expanded'], false);
  opener.onClick();
  assert.equal(render().button('Close cross-check')['aria-controls'], 'scope');
  assert.deepEqual(events.splice(0), ['search', 'start']);
  const select = index => render().boxes[index].onChange({ target: { checked: true } });
  return { items, events, requests, render, select, scanCount: () => scans };
}

test('cross-check keeps selected scope visible and submits it across changing searches', async () => {
  const { items, events, requests, render, select, scanCount } = scenario();
  items.splice(2);
  items[0].title = 'Receipt';
  items[1].title = 'Retry';
  select(0);
  render().search('Retry');
  const filtered = render();
  assert.equal(filtered.boxes.length, 1);
  assert.equal(filtered.remove[0]['aria-label'], 'Remove REQ-001 from cross-check');
  select(0);
  render().search('unmatched');
  const empty = render();
  assert.equal(empty.boxes.length, 0);
  empty.button('Close cross-check').onClick();
  const scansBeforeClose = scanCount();
  const closed = render();
  render();
  assert.equal(scanCount(), scansBeforeClose, 'hidden search remains idle through parent renders');
  closed.button('Cross-check scope').onClick();
  const reopened = render();
  assert.equal(reopened.boxes.length, 0, 'reopening retains the search');
  assert.equal(reopened.submit.disabled, false);
  const operation = reopened.submit.onClick();
  assert.equal(requests[0].workspace, 'pilot');
  assert.deepEqual(requests[0].ids, ['0', '1']);
  requests[0].resolve({
    requirements: items.map(({ id, reference, revision }) => ({ id, reference, revision })),
    findings: [{ references: ['REQ-001'], category: 'scope_gap', finding: 'The retry owner is unclear.', question: 'Who owns retry handling?' }],
    model: 'test',
  });
  await operation;
  const { track, remove } = render();
  assert.equal(track.disabled, false);
  track.onClick();
  assert.deepEqual(events.at(-1), ['AI review · REQ-001 r1\nQuestion: Who owns retry handling?\n\nContext to confirm: The retry owner is unclear.', '0']);
  remove[0].onClick();
  assert.equal(render().submit.disabled, true);
});

test('removal targets the following selection, then the previous one, then search at every scope size', () => {
  for (let size = 1; size <= 8; size++) {
    for (let index = 0; index < size; index++) {
      const { select, render, events } = scenario();
      for (let i = 0; i < size; i++) select(i);
      const { remove } = render();
      const expected = (remove[index + 1] ?? remove[index - 1])?.['aria-label'] ?? 'search';
      remove[index].onClick();
      const next = render();
      assert.equal(next.remove.length, size - 1);
      assert.equal(next.submit.disabled, size <= 2);
      assert.equal(next.boxes[index].checked, false);
      render();
      assert.deepEqual(events, [expected, 'start']);
    }
  }
});

test('a refreshed scope keeps unavailable references removable and excludes them from new requests', async () => {
  const { select, items, requests, render } = scenario();
  select(1);
  await render().submit.onClick();
  for (let index = 2; index <= 8; index++) select(index);
  assert.equal(render().boxes[0].disabled, true);
  select(0);
  select(4);
  assert.equal(render().remove.length, 8);
  items.splice(4, 1);
  const stale = render();
  assert.equal(stale.submit.disabled, true);
  assert.equal(stale.remove[3]['aria-label'], 'Remove REQ-005 from cross-check');
  await stale.submit.onClick();
  assert.equal(requests.length, 0);
  stale.remove[3].onClick();
  assert.equal(render().boxes[0].disabled, false);
  select(0);
  const operation = render().submit.onClick();
  assert.deepEqual(requests[0].ids, ['1', '2', '3', '5', '6', '7', '8', '0']);
  requests[0].reject(new Error('ai_unavailable'));
  await operation;
  assert.match(render().alert, /AI is unavailable/);
  assert.equal(render().remove.length, 8);
  assert.equal(render().submit.disabled, false);
});

test('results focus once and only the same selection and revisions can seed a question', async () => {
  const { select, items, requests, render, events } = scenario();
  select(1);
  select(0);
  const operation = render().submit.onClick();
  const waiting = render();
  assert.ok([...waiting.boxes, ...waiting.remove, waiting.submit].every(control => control.disabled));
  await waiting.submit.onClick();
  assert.equal(requests.length, 1);
  requests[0].resolve({
    requirements: items.slice(0, 2).map(({ id, reference, revision }) => ({ id, reference, revision })),
    findings: [{ category: 'duplicate_work', question: 'Who notifies?', finding: 'Two teams.', references: ['REQ-002', 'REQ-001'] }],
  });
  await operation;
  const { track } = render();
  assert.equal(track['aria-label'], 'Track review question · Who notifies?');
  assert.equal(track.disabled, false);
  assert.deepEqual(events.splice(0), ['Cross-check results', 'start']);
  track.onClick();
  assert.deepEqual(events.splice(0), [['AI review · REQ-002 r1, REQ-001 r1\nQuestion: Who notifies?\n\nContext to confirm: Two teams.', null]]);
  render().boxes[1].onChange({ target: { checked: false } });
  select(2);
  assert.equal(render().track.disabled, true);
  render().track.onClick();
  render().boxes[2].onChange({ target: { checked: false } });
  select(1);
  assert.equal(render().track.disabled, false);
  items[0].revision++;
  assert.equal(render().track.disabled, true);
  render().track.onClick();
  assert.deepEqual(events, []);
});
