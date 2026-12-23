const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadPureTs, loadComponentTs } = require('./helpers/load-pure-ts');
const before = { reference: 'REQ-001', source_id: 's1' };
const event = { id: 'history', revision: 2, action: 'edited', created_at: '2026-09-22', actor_id: 'reviewer', before, after: { ...before, source_id: 's2' } };
const dependencies = {
  react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
  '@tanstack/react-query': { useQuery: () => ({ data: { total: 1, items: [event] } }) },
  './fields': { priorities: {} },
  '@/lib/requirement-history': loadPureTs('requirement-history.ts'),
  '@/lib/requirement-errors': { requirementErrorMessage: String },
  '@/lib/api': { api: {} }, '@/lib/date-time': { formatLocalDateTime: String },
  '@/components/ui': { Button: ({ children }) => React.createElement('button', {}, children) },
};
const { RequirementHistoryPanel } = loadComponentTs('requirements/RequirementHistoryPanel.tsx', dependencies);
const render = sources => renderToStaticMarkup(React.createElement(RequirementHistoryPanel, { workspaceId: 'w1', request: { id: 'r1' }, revision: 2, sourceNames: new Map(sources), onClose() {} }));
test('source history uses readable titles while preserving distinct evidence identifiers', () => {
  const html = render([['s1', 'Operations SOP'], ['s2', 'Operations SOP']]);
  assert.ok(html.includes('Operations SOP (s1)'));
  assert.ok(html.includes('Operations SOP (s2)'));
  const missing = render([['s2', 'Updated interview']]);
  assert.ok(missing.includes('Source unavailable (s1)'));
  assert.ok(missing.includes('Updated interview (s2)'));
});

const { descendants } = require('./helpers/react-tree');

function historyHarness() {
  const state = [];
  const events = [];
  let cursor;
  const control = name => ({
    focus: () => events.push(name),
    scrollIntoView: options => events.push(options.block),
  });
  const Button = () => null;
  let query;
  const { RequirementHistoryPanel: Panel } = loadComponentTs('requirements/RequirementHistoryPanel.tsx', {
    ...dependencies,
    react: {
      useEffect() {},
      useRef: initial => state[cursor++] ??= { current: initial },
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], value => { state[index] = value; }];
      },
    },
    '@tanstack/react-query': { useQuery: ({ queryKey }) => {
      const offset = queryKey.at(-1);
      return query || { data: { total: 21, items: Array.from({ length: Math.min(10, 21 - offset) }, (_, i) => ({ ...event, id: String(i + offset) })) } };
    } },
    '@/components/ui': { Button },
  });
  const request = { id: 'r1' };
  function draw({ opening = request, revision = 2, response } = {}) {
    cursor = 0;
    query = response;
    const tree = Panel({ request: opening, workspaceId: 'w1', revision, sourceNames: new Map() });
    const title = descendants(tree, 'h2')[0];
    const result = descendants(tree, 'p').find(item => item.props.role);
    title.props.ref?.(control('title'));
    if (result?.props.ref) result.props.ref.current = control('range');
    return {
      title, result,
      click: label => descendants(tree, Button).find(node => node.props.children === label).props.onClick(),
    };
  }
  return { draw, events };
}

test('history focuses its heading on each opening and never on background data changes', () => {
  const { draw, events } = historyHarness();
  assert.equal(draw().title.props.tabIndex, -1);
  draw({ response: { isPending: true } });
  draw();
  draw({ opening: { id: 'r1' } });
  assert.deepEqual(events, ['title', 'start', 'title', 'start']);
});

test('history paging keeps one range target through loading, errors and retries', () => {
  const { draw, events } = historyHarness();
  const first = draw();
  assert.equal(first.result.props.tabIndex, -1);
  first.click('Older changes');
  const loading = draw({ response: { isPending: true } });
  assert.equal(loading.result.props.role, 'status');
  const failed = draw({ response: { isError: true, error: new Error('No connection'), refetch: () => events.push('retry') } });
  assert.equal(failed.result.props.role, 'alert');
  failed.click('Retry history');
  assert.deepEqual(events, ['title', 'start', 'range', 'start', 'range', 'start', 'retry']);
  const second = draw();
  assert.match(renderToStaticMarkup(second.result), /Changes 11–20 of 21/);
  second.click('Older changes');
  assert.match(renderToStaticMarkup(draw().result), /Changes 21–21 of 21/);
  draw().click('Newer changes');
  assert.match(renderToStaticMarkup(draw().result), /Changes 11–20 of 21/);
  draw().click('Latest changes');
  assert.match(renderToStaticMarkup(draw().result), /Changes 1–10 of 21/);
  draw().click('Older changes');
  assert.match(renderToStaticMarkup(draw({ revision: 3 }).result), /Changes 1–10 of 21/);
});
