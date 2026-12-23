const { descendants } = require('./helpers/react-tree');
const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const query = require('@tanstack/react-query');
const { loadPureTs, loadComponentTs } = require('./helpers/load-pure-ts');
const drafts = loadPureTs('requirement-editor-cache.ts');
const workspace = loadPureTs('requirement-workspace.ts');

function loadDecisionLog(overrides = {}) {
  const dependencies = {
    './BoundedText': loadComponentTs('requirements/BoundedText.tsx', {
      'react/jsx-runtime': require('react/jsx-runtime'), '@/lib/requirement-text': loadPureTs('requirement-text.ts'),
    }),
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@tanstack/react-query': query, './fields': { inputStyle: '' },
    '@/lib/requirement-workspace': workspace, '@/lib/requirement-editor-cache': drafts,
    '@/lib/requirement-errors': { requirementErrorMessage: String },
    '@/lib/api': { api: {}, APIError: Error },
    '@/lib/date-time': { formatLocalDateTime: value => value },
    '@/components/ui': {
      Button: ({ children, disabled, type, ...props }) => React.createElement('button', { disabled, type, 'aria-expanded': props['aria-expanded'], 'aria-describedby': props['aria-describedby'] }, children),
      ConfirmDialog: () => null,
    },
  };
  Object.assign(dependencies, overrides);
  const { DecisionLog } = loadComponentTs('requirements/DecisionLog.tsx', dependencies);
  return DecisionLog;
}
const DecisionLog = loadDecisionLog();
const decisions = Array.from({ length: 200 }, (_, index) => ({
  id: `d${index}`, requirement_id: 'r1', question: `Business question ${index}`,
  owner_role: 'Sponsor', status: 'open', blocking: true,
}));
function render({ component = DecisionLog, open = true, scope = '', draft, pending = false, records = decisions, decisionRequest, requirements = [{ id: 'r1', reference: 'REQ-001', title: 'Receipt' }] } = {}) {
  const client = new query.QueryClient();
  if (draft) drafts.rememberRequirementDecisionDraft(client, 'owner', 'w1', draft);
  try {
    return renderToStaticMarkup(React.createElement(query.QueryClientProvider, { client },
      React.createElement(component, {
        workspaceId: 'w1', userId: 'owner', requirements,
        decisions: records, open, scope, pending, decisionRequest, onFindRequirements() {}, onPendingChange() {}, seed: null, onToggle() {}, onScopeChange() {}, onSeedUsed() {}, async onSaved() {},
      })));
  } finally { client.clear(); }
}
test('large decision register renders only its first batch while totals cover all records', () => {
  const html = render();
  assert.equal((html.match(/<article/g) || []).length, 20);
  assert.ok(html.includes('Showing 20 of 200 matching records'));
  assert.ok(html.includes('Show more records'));
  assert.ok(!html.includes('Business question 199'));
});
test('restored answer beyond the first batch remains editable, including outside the selected scope', () => {
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd199', resolution: 'Unsubmitted business rationale' };
  const html = render({ draft });
  assert.equal((html.match(/<article/g) || []).length, 21);
  assert.ok(html.includes('Business question 199'));
  assert.ok(html.includes('Unsubmitted business rationale</textarea>'));
  const scoped = render({ draft, scope: 'r2' });
  assert.equal((scoped.match(/<article/g) || []).length, 1);
  assert.ok(scoped.includes('Unsubmitted business rationale</textarea>'));
});
test('closed register does not render hidden decision cards or answer forms', () => {
  const html = render({ open: false });
  assert.equal((html.match(/<article/g) || []).length, 0);
  assert.ok(!html.includes('<textarea'));
  assert.ok(html.includes('200 open'));
});

test('suggested question beyond the first batch is placed first without losing another answer draft', () => {
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd198', resolution: 'Keep this unfinished answer' };
  const html = render({ decisionRequest: { id: 'd199' }, draft });
  assert.ok(html.includes('Suggested business question'));
  assert.ok(html.indexOf('Business question 199') < html.indexOf('Business question 0'));
  assert.ok(html.includes('Keep this unfinished answer</textarea>'));
  assert.equal((html.match(/<article/g) || []).length, 21);
  assert.equal(decisions[0].id, 'd0');
});

test('workspace save blocks question submission and answer actions', () => {
  const html = render({ pending: true });
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /<button disabled="" type="submit">Track question<\/button>/);
  assert.match(html, /<button disabled="" aria-describedby="decision-d0-question">Record an answer<\/button>/);
});
test('workspace save also protects a restored answer until the shared operation finishes', () => {
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd199', resolution: 'Unsubmitted business rationale' };
  const html = render({ pending: true, draft });
  assert.match(html, /<textarea disabled="" required=""/);
  assert.match(html, /<button disabled="" type="submit">Record decision<\/button>/);
  const ready = render({ pending: false, draft });
  assert.match(ready, /<button type="submit">Record decision<\/button>/);
});

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
function findForm(node) {
  if (!node || typeof node !== 'object') return undefined;
  if (node.type === 'form') return node;
  return React.Children.toArray(node.props?.children).map(findForm).find(Boolean);
}
test('decision save reports busy through the request and subsequent refresh, then releases it', async () => {
  const request = deferred();
  const refresh = deferred();
  const changes = [];
  const client = new query.QueryClient();
  const Component = loadDecisionLog({
    react: { ...React, useRef: initial => ({ current: initial }), useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}], useEffect() {}, useMemo: compute => compute() },
    '@tanstack/react-query': { useQueryClient: () => client },
    '@/lib/api': { api: { addRequirementDecision: () => request.promise }, APIError: Error },
  });
  try {
    const tree = Component({ workspaceId: 'w1', userId: 'owner', requirements: [], decisions: [], open: true,
      scope: '', seed: null, pending: false, onPendingChange: value => changes.push(value),
      onToggle() {}, onScopeChange() {}, onSeedUsed() {}, onSaved: () => refresh.promise });
    findForm(tree).props.onSubmit({ preventDefault() {} });
    assert.deepEqual(changes, [true], 'the workspace must know about the request immediately');
    request.resolve();
    await new Promise(setImmediate);
    assert.deepEqual(changes, [true], 'saved data is still refreshing');
    refresh.resolve({ isError: false });
    await new Promise(setImmediate);
    assert.deepEqual(changes, [true, false]);
  } finally { client.clear(); }
});

test('decision navigation distinguishes a known requirement, whole initiative and unavailable scope', () => {
  const html = render({ records: [
    { ...decisions[0], id: 'known', requirement_id: 'r1' },
    { ...decisions[0], id: 'global', requirement_id: null },
    { ...decisions[0], id: 'missing', requirement_id: 'removed' },
  ] });
  assert.equal((html.match(/href="#requirement-list"/g) || []).length, 1);
  assert.equal((html.match(/href="#requirement-r1"/g) || []).length, 1);
  assert.ok(html.includes('Find REQ-001'));
  assert.ok(html.includes('View initiative requirements'));
  assert.ok(html.includes('Requirement unavailable'));
});

test('recording an answer retains an actionable follow-up after the open question disappears', async () => {
  const client = new query.QueryClient();
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd0', resolution: 'Agreed receipt within thirty seconds' };
  drafts.rememberRequirementDecisionDraft(client, 'owner', 'w1', draft);
  const state = [];
  let cursor = 0;
  let pending = false;
  let saved = false;
  const targets = [];
  const Component = loadDecisionLog({
    react: { ...React, useRef: initial => state[cursor++] ??= { current: initial }, useEffect() {}, useMemo: compute => compute(), useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    } },
    '@tanstack/react-query': { useQueryClient: () => client },
    '@/lib/api': { api: { async resolveRequirementDecision(id, decisionId, answer) {
      assert.equal(id, 'w1'); assert.equal(decisionId, 'd0'); assert.equal(answer, draft.resolution);
    } }, APIError: Error },
  });
  function renderTree() {
    cursor = 0;
    return Component({ workspaceId: 'w1', userId: 'owner', requirements: [{ id: 'r1', reference: 'REQ-001' }],
      decisions: saved ? [{ ...decisions[0], status: 'resolved', resolution: draft.resolution }] : [decisions[0]],
      open: true, scope: '', seed: null, pending, onPendingChange: value => { pending = value; },
      onToggle() {}, onScopeChange() {}, onSeedUsed() {}, onFindRequirements: id => targets.push(id),
      async onSaved() { saved = true; return { isError: false }; } });
  }
  try {
    descendants(renderTree(), 'form')[1].props.onSubmit({ preventDefault() {} });
    assert.equal(pending, true);
    await new Promise(setImmediate);
    assert.equal(pending, false);
    const tree = renderTree();
    const html = renderToStaticMarkup(tree);
    assert.ok(html.includes('Decision recorded. Check the affected requirements'));
    assert.ok(!html.includes('Business question 0'));
    const link = descendants(tree, 'a').find(item => item.props.href === '#requirement-r1');
    link.props.onClick();
    assert.deepEqual(targets, ['r1']);
  } finally { client.clear(); }
});

test('opening a suggestion clears old register filters without changing an answer', () => {
  const client = new query.QueryClient();
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd198', resolution: 'Preserved answer rationale' };
  drafts.rememberRequirementDecisionDraft(client, 'owner', 'w1', draft);
  const state = [], effects = [];
  let cursor = 0;
  const Component = loadDecisionLog({
    react: { ...React, useRef: initial => state[cursor++] ??= { current: initial }, useMemo: compute => compute(), useEffect: effect => effects.push(effect), useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    } },
    '@tanstack/react-query': { useQueryClient: () => client },
  });
  function tree(decisionRequest) {
    cursor = 0; effects.length = 0;
    return Component({ workspaceId: 'w1', userId: 'owner', requirements: [], decisions,
      open: true, scope: '', seed: null, pending: false, decisionRequest, onFindRequirements() {} });
  }
  try {
    const first = tree(null);
    descendants(first, 'input').find(node => node.props.type === 'search').props.onChange({ target: { value: 'No matching question' } });
    descendants(first, 'select').find(node => node.props.value === 'open').props.onChange({ target: { value: 'recorded' } });
    assert.ok(!renderToStaticMarkup(tree(null)).includes('Business question 199'));
    const request = { id: 'd199' };
    tree(request);
    effects.forEach(effect => effect());
    const html = renderToStaticMarkup(tree(request));
    assert.ok(html.includes('Business question 199'));
    assert.ok(!html.includes('No matching question'));
    assert.ok(html.includes('Preserved answer rationale</textarea>'));
    const historyRequest = { id: '', includeRecorded: true };
    tree(historyRequest);
    effects.forEach(effect => effect());
    const historyTree = tree(historyRequest);
    assert.ok(descendants(historyTree, 'select').some(node => node.props.value === 'all'));
    assert.ok(renderToStaticMarkup(historyTree).includes('Preserved answer rationale</textarea>'));
  } finally { client.clear(); }
});


test('collapsed decision summary separates deferred blockers from current or unknown scope', () => {
  const records = [
    { ...decisions[0], id: 'deferred', requirement_id: 'later' },
    { ...decisions[0], id: 'global', requirement_id: null },
    { ...decisions[0], id: 'unknown', requirement_id: 'missing' },
    { ...decisions[0], id: 'resolved', status: 'resolved' },
    { ...decisions[0], id: 'exploratory', blocking: false },
  ];
  const html = render({ open: false, records, requirements: [{ id: 'later', reference: 'REQ-002', title: 'Later', priority: 'wont' }] });
  assert.ok(html.includes('2 affect current scope or need scope confirmation'));
  assert.ok(html.includes('1 relate only to deferred requirements'));
  assert.ok(!html.includes('<article'));
  assert.ok(!render({ records: [] }).includes('affect current scope'));
});


test('closed decision log keeps summary counts without evaluating the hidden register', () => {
  let scans = 0;
  const component = loadDecisionLog({ '@/lib/requirement-workspace': {
    ...workspace, filterDecisions(...args) { scans++; return workspace.filterDecisions(...args); },
  } });
  const html = render({ component, open: false });
  assert.equal(scans, 0);
  assert.ok(html.includes('200 open'));
  assert.ok(html.includes('200 blocking'));
  assert.ok(render({ component }).includes('Business question 0'));
  assert.equal(scans, 1);
});

test('the decision disclosure and the related-decision links name visible destinations', () => {
  for (const open of [true, false]) {
    const html = render({ open });
    assert.match(html, new RegExp('aria-expanded="' + open + '"'));
    assert.equal((html.match(/id="business-decisions"/g) || []).length, 1);
    if (open) {
      assert.match(html, /<h3 [^>]*id="business-decisions"[^>]*tabindex="-1"/);
      assert.match(html, /<h4 [^>]*tabindex="-1"/);
      assert.match(html, /aria-describedby="[^"]+-question"/);
    }
  }
});

function decisionNavigation() {
  let cursor = 0;
  const state = [];
  const events = [];
  const client = new query.QueryClient();
  const Button = () => null;
  const ConfirmDialog = () => null;
  const Component = loadDecisionLog({
    react: {
      ...React, useMemo: compute => compute(), useEffect() {}, useId: () => 'register',
      useRef: initial => state[cursor++] ??= { current: initial },
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
      },
    },
    '@tanstack/react-query': { useQueryClient: () => client },
    '@/components/ui': { Button, ConfirmDialog },
  });
  const control = name => ({
    focus: () => events.push(name),
    scrollIntoView: ({ block }) => events.push(block),
  });
  function draw(decisionRequest) {
    cursor = 0;
    const tree = Component({ workspaceId: 'w1', userId: 'owner', requirements: [], decisions,
      open: true, scope: '', seed: null, pending: false, decisionRequest, onFindRequirements() {} });
    const buttons = descendants(tree, Button);
    const headings = descendants(tree, 'h4');
    const labels = descendants(tree, 'label');
    const register = descendants(tree, 'h3').find(node => node.props.children === 'Decision register');
    register.props.ref?.(control('register'));
    headings.forEach(node => node.props.ref?.(control(node.props.children)));
    labels.forEach(node => node.props.ref?.({ control: control(node.props.children[0]) }));
    buttons.forEach(node => node.props.ref?.(control(node.props.children)));
    return {
      click: (label, index = 0) => buttons.filter(node => node.props.children === label)[index].props.onClick(),
      search: value => descendants(tree, 'input').find(node => node.props.type === 'search').props.onChange({ target: { value } }),
      answer: value => labels.find(node => node.props.children[0] === 'Decision and rationale').props.children[1].props.onChange({ target: { value } }),
      dialog: descendants(tree, ConfirmDialog)[0].props,
    };
  }
  return { draw, events };
}

test('suggestions focus the requested question once per activation, including a repeated request', () => {
  const { draw, events } = decisionNavigation();
  const request = { id: 'd199' };
  draw().search('no match');
  draw(request);
  draw(request).search('no match');
  draw(request);
  assert.deepEqual(events, ['Business question 199', 'start']);
  draw({ ...request });
  assert.deepEqual(events, ['Business question 199', 'start', 'Business question 199', 'start']);
});

test('opening and cancelling an answer returns to its action or the register if filtered out', () => {
  for (const filtered of [true, false]) {
    const { draw, events } = decisionNavigation();
    draw().click('Record an answer');
    const form = draw();
    if (filtered) form.search('no match');
    draw().click('Cancel');
    draw();
    draw();
    assert.deepEqual(events, ['Decision and rationale', 'center', ...(filtered ? ['register', 'start'] : ['Record an answer', 'center'])]);
  }
});

test('keeping or replacing an answer moves focus only after the draft guard closes', () => {
  for (const replace of [true, false]) {
    const { draw, events } = decisionNavigation();
    draw().click('Record an answer');
    draw().answer('Keep my answer');
    draw().click('Record an answer');
    const { dialog } = draw();
    assert.equal(dialog.open, true);
    assert.deepEqual(events, ['Decision and rationale', 'center']);
    if (replace) dialog.onConfirm();
    else dialog.onOpenChange(false);
    draw();
    draw();
    assert.deepEqual(events, ['Decision and rationale', 'center', 'Decision and rationale', 'center']);
  }
});

function saveScenario() {
  const request = deferred();
  const refresh = deferred();
  const events = [];
  const client = new query.QueryClient();
  const state = [];
  let cursor = 0;
  let pending = false;
  const doc = { activeElement: null };
  const node = {
    ownerDocument: doc,
    focus: () => { doc.activeElement = node; events.push('focus'); },
    scrollIntoView: ({ block }) => events.push(block),
  };
  const Component = loadDecisionLog({
    react: { ...React, useMemo: fn => fn(), useEffect() {},
      useRef: initial => state[cursor++] ??= { current: initial },
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
      },
    },
    '@tanstack/react-query': { useQueryClient: () => client },
    '@/lib/api': { api: { addRequirementDecision: () => request.promise }, APIError: Error },
  });
  function draw(open = true, refreshFailed = false) {
    cursor = 0;
    const tree = Component({ workspaceId: 'w1', userId: 'owner', requirements: [], decisions: [],
      open, scope: '', seed: null, pending, refreshFailed, onToggle() {},
      onPendingChange: value => { pending = value; }, onSaved: () => refresh.promise });
    const result = descendants(tree, 'div').find(child => ['status', 'alert'].includes(child.props.role));
    result?.props.ref?.(node);
    return { submit: () => findForm(tree).props.onSubmit({ preventDefault() {} }), html: renderToStaticMarkup(tree) };
  }
  return { draw, request, refresh, events, leave() { doc.activeElement = {}; } };
}

test('the save receipt follows the shared refresh without taking focus back from readers', async () => {
  for (const moved of [false, true]) {
    for (const failed of [false, true]) {
      const { draw, request, refresh, leave, events } = saveScenario();
      draw().submit();
      assert.match(draw().html, /Tracking question/);
      assert.deepEqual(events, ['focus', 'start']);
      if (moved) leave();
      request.resolve();
      await new Promise(setImmediate);
      assert.match(draw().html, /Tracking question/);
      refresh.resolve({ isError: failed });
      await new Promise(setImmediate);
      const { html } = draw(!moved, failed);
      assert.match(html, /Question tracked/);
      assert.equal(html.includes('Refresh the initiative'), failed);
      assert.ok(!draw().html.includes('Refresh the initiative'));
      assert.deepEqual(events, moved ? ['focus', 'start'] : ['focus', 'start', 'start']);
    }
  }
});

test('a rejected question points back to the editable draft and never claims it was saved', async () => {
  const { draw, request } = saveScenario();
  draw().submit();
  draw();
  request.resolve(Promise.reject(new Error('Check the owner role')));
  await new Promise(setImmediate);
  const { html } = draw();
  assert.match(html, /role="alert"/);
  assert.match(html, /Check the owner role/);
  assert.match(html, /href="#decision-question"/);
  assert.match(html, /id="decision-question"/);
  assert.ok(!html.includes('Question tracked'));
});

test('the register distinguishes an unrelated draft from results and offers a direct way back', () => {
  const draft = { question: '', owner: '', requirementId: '', blocking: true, resolving: 'd55', resolution: 'Follow up with the sponsor' };
  const html = render({ scope: 'r2', draft });
  assert.ok(html.includes('No questions or decisions match this view.'));
  assert.ok(html.includes('Outside these filters'));
  assert.ok(html.includes('Reset decision filters'));
  assert.ok(html.includes('href="#decision-answer"'));
  assert.ok(html.includes('Follow up with the sponsor'));
  assert.equal((html.match(/<article/g) || []).length, 1);
  const normal = render({ draft });
  assert.ok(!normal.includes('Outside these filters'));
  assert.ok(normal.includes('Showing 21 of 200 matching records'));
  assert.ok(!render().includes('Reset decision filters'));
});

test('showing more records focuses the next heading once per batch through the last page', () => {
  const { draw, events } = decisionNavigation();
  const expected = [];
  for (let offset = 20; offset < 200; offset += 20) {
    draw().click('Show more records');
    draw();
    draw();
    expected.push('Business question ' + offset, 'start');
    assert.deepEqual(events, expected);
  }
});
