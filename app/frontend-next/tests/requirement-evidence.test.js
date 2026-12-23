const { descendants } = require('./helpers/react-tree');
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadPureTs } = require('./helpers/load-pure-ts');
const { locateEvidenceQuote: locate } = loadPureTs('requirement-evidence.ts');

test('repeated quotations navigate exact positions including Unicode and overlapping matches', () => {
  const quote = '😀 Confirm receipt.';
  const content = `${quote}\nEarlier correspondence:\n${quote}`;
  const second = content.lastIndexOf(quote);
  assert.deepEqual(locate(content, quote), { position: 0, previous: -1, next: second });
  assert.deepEqual(locate(content, quote, second), { position: second, previous: 0, next: -1 });
  assert.equal(content.slice(second, second + quote.length), quote);
  assert.deepEqual(locate('aaaaa', 'aaa', 1), { position: 1, previous: 0, next: 2 });
});

test('unique, missing or changed quotations do not produce stale navigation targets', () => {
  assert.deepEqual(locate('A receipt is required.', 'receipt'), { position: 2, previous: -1, next: -1 });
  assert.deepEqual(locate('A receipt is required.', 'receipt', 8), { position: 2, previous: -1, next: -1 });
  assert.deepEqual(locate('Source text', ''), { position: -1, previous: -1, next: -1 });
  assert.deepEqual(locate('Source text', 'missing', 0), { position: -1, previous: -1, next: -1 });
});

function explorer() {
  const { loadComponentTs } = require('./helpers/load-pure-ts');
  const quote = 'Confirm receipt within 30 seconds.';
  const content = `${quote}\nPrevious message:\n${quote}`;
  const state = [];
  let cursor = 0;
  const writes = [];
  const focusRequestRef = { current: null };
  const { SourceExplorer } = loadComponentTs('requirements/SourceExplorer.tsx', {
    react: {
      useState: initial => { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], next => { state[index] = next; }]; },
      useMemo: calculate => calculate(), useRef: initial => { const index = cursor++; return state[index] ??= { current: initial }; }, useId: () => 'passage',
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '@/lib/requirement-errors': loadPureTs('requirement-errors.ts'),
    '@/lib/requirement-evidence': { locateEvidenceQuote: locate },
    '@/lib/requirement-text': loadPureTs('requirement-text.ts'),
    '@/lib/requirement-editor-cache': { readRequirementPassage: () => quote, rememberRequirementPassage: (...args) => writes.push(args.slice(1)) },
    'lucide-react': { Sparkles: 'span' }, '@/components/ui': { Button: 'button' }, './fields': { Field: 'label', inputStyle: '' },
  });
  const focus = { quote, reference: 'REQ-001' };
  const render = (props = {}) => { cursor = 0; return SourceExplorer({ userId: 'u', workspaceId: 'w', sourceId: 's', content, focus, busy: false, canAI: false, onCapture() {}, onExplore: async () => {}, title: 'Procedure', focusRequestRef, ...props }); };
  const button = (tree, label) => descendants(tree, 'button').find(node => node.props.children === label);
  return { render, button, quote, content, writes, focusRequestRef };
}

test('source navigation moves the highlight while keeping the selected passage intact', () => {
  const { render, button, quote, content, writes } = explorer();
  const offset = tree => descendants(tree, 'pre')[0].props.children.props.children[0].length;
  let tree = render();
  assert.equal(offset(tree), 0);
  assert.equal(button(tree, 'Previous occurrence').props.disabled, true);
  button(tree, 'Next occurrence').props.onClick();
  tree = render();
  assert.equal(offset(tree), content.lastIndexOf(quote));
  const pieces = descendants(tree, 'pre')[0].props.children.props.children;
  assert.equal(pieces[0] + pieces[1].props.children + pieces[2], content);
  assert.equal(button(tree, 'Next occurrence').props.disabled, true);
  assert.equal(descendants(tree, 'textarea')[0].props.value, quote);
  button(tree, 'Previous occurrence').props.onClick();
  tree = render();
  assert.equal(offset(tree), 0);
  button(tree, 'Next occurrence').props.onClick();
  tree = render({ focus: { quote, reference: 'REQ-002' } });
  assert.equal(offset(tree), 0);
  assert.equal(descendants(tree, 'mark')[0].props['aria-label'], 'Evidence for REQ-002');
  assert.deepEqual(writes, []);
});

function target() {
  const events = [];
  return { events, ownerDocument: {}, focus() { events.push('focus'); }, scrollIntoView({ block }) { events.push(block); } };
}

test('clearing a passage returns to its labelled field and clears only this source', () => {
  const { render, button, writes } = explorer();
  const tree = render();
  const field = descendants(tree, 'textarea')[0].props;
  assert.equal(descendants(tree, 'pre')[0].props.role, 'region');
  const input = target();
  field.ref.current = input;
  button(tree, 'Clear passage').props.onClick();
  assert.deepEqual(input.events, ['focus', 'center']);
  assert.deepEqual(writes, [['u', 'w', 's', '']]);
  const cleared = render();
  assert.equal(descendants(cleared, 'textarea')[0].props.value, '');
  assert.equal(button(cleared, 'Clear passage'), undefined);
  assert.equal(button(cleared, 'Draft a requirement from this passage').props.disabled, true);
});

test('passage descriptions include the current count, guidance and only applicable validation', () => {
  const { render, quote } = explorer();
  for (const value of ['no match here', '', quote]) {
    descendants(render(), 'textarea')[0].props.onChange({ target: { value } });
    const tree = render();
    const input = descendants(tree, 'textarea')[0].props;
    const invalid = Boolean(value && value !== quote);
    assert.equal(input['aria-invalid'], invalid);
    const descriptions = input['aria-describedby'].split(' ').map(id => descendants(tree, 'p').find(p => p.props.id === id)?.props.children);
    assert.ok(descriptions.every(Boolean));
    assert.match(descriptions.flat().join(''), /12,000 characters/);
    assert.match(descriptions.flat().join(''), /4,000 characters/);
    assert.equal(descriptions.flat().join('').includes('matching an exact passage'), invalid);
  }
});

test('only the requested source or a still-focused loading panel transfers focus to the text or quote', () => {
  for (const requested of [true, false]) {
    for (const moved of [true, false]) {
      for (const quoted of [true, false]) {
        const { render, focusRequestRef } = explorer();
        const panel = target();
        focusRequestRef.current = requested ? 's' : null;
        const loading = render({ content: undefined, loading: true });
        loading.props.ref(panel);
        assert.equal(panel.events.includes('focus'), requested);
        assert.equal(focusRequestRef.current, null);
        panel.ownerDocument.activeElement = requested && !moved ? panel : target();
        const tree = render(quoted ? {} : { focus: undefined });
        const source = target();
        descendants(tree, 'pre')[0].props.ref.current = source;
        const mark = target();
        if (quoted) descendants(tree, 'mark')[0].props.ref.current = mark;
        tree.props.ref(panel);
        assert.equal(source.events.includes('focus'), requested && !moved && !quoted);
        assert.equal(mark.events.includes('focus'), requested && !moved && quoted);
      }
    }
  }
});

test('retry anchors the loading panel before starting a new source request', () => {
  const { render, button } = explorer();
  const panel = target();
  const tree = render({ content: undefined, error: new Error('Offline'), onRetry: () => panel.events.push('retry') });
  tree.props.ref(panel);
  button(tree, 'Retry loading source').props.onClick();
  assert.deepEqual(panel.events, ['focus', 'start', 'retry']);
});
