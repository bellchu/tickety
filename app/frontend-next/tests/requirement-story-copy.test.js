const assert = require('node:assert/strict');
const test = require('node:test');
const { loadComponentTs } = require('./helpers/load-pure-ts');
const { descendants } = require('./helpers/react-tree');

function scenario() {
  const states = [];
  const events = [];
  let cursor;
  const { StoryCopy } = loadComponentTs('requirements/StoryCopy.tsx', {
    react: {
      useId: () => 'copy-status',
      useRef: current => states[cursor++] ??= { current },
      useState: initial => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], value => { states[index] = value; }];
      },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    './fields': { inputStyle: '', controlScrollMargins: '' },
    '@/components/ui': { Button: 'button' },
  });
  const trigger = {};
  const ownerDocument = { activeElement: trigger };
  function render(props = {}) {
    cursor = 0;
    const tree = StoryCopy({
      reference: 'US-001', enabled: true, snapshot: 2,
      getText: () => 'Story\nSign-off and evidence', onPendingChange: value => events.push(value),
      ...props,
    });
    const [copy, select] = descendants(tree, 'button').map(el => el.props);
    copy.ref.current = trigger;
    descendants(tree, 'div').find(el => el.props.ref).props.ref({
      ownerDocument, scrollIntoView: ({ block }) => events.push(block),
    });
    const manual = descendants(tree, 'textarea')[0]?.props;
    const status = descendants(tree, 'p')[0].props;
    return { copy, select, manual, message: status.children.filter(Boolean).join('') };
  }
  return { render, events, ownerDocument };
}

test('copy preserves focus and feedback belongs to the same available snapshot only', async t => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else delete navigator.clipboard;
  });
  for (const outcome of ['copied', 'denied', 'unsupported']) {
    for (const moved of [false, true]) {
      const { render, events, ownerDocument } = scenario();
      const gate = Promise.withResolvers();
      const writes = [];
      const clipboard = { writeText(text) { writes.push(text); return gate.promise; } };
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: outcome === 'unsupported' ? undefined : clipboard,
      });
      await render({ enabled: false }).copy.onClick();
      assert.deepEqual(events, []);
      const button = render().copy;
      assert.equal(button['aria-label'], 'Copy story · US-001');
      const request = button.onClick();
      if (outcome !== 'unsupported') {
        const waiting = render({ enabled: false });
        assert.equal(waiting.copy.disabled, false);
        assert.equal(waiting.copy['aria-disabled'], true);
        assert.equal(waiting.copy['aria-busy'], true);
        await waiting.copy.onClick();
        if (outcome === 'copied') gate.resolve();
        else gate.reject(new Error('Private browser error'));
      }
      if (moved) ownerDocument.activeElement = {};
      await request;
      assert.deepEqual(writes, outcome === 'unsupported' ? [] : ['Story\nSign-off and evidence']);
      assert.deepEqual(events.filter(event => typeof event === 'boolean'), [true, false]);
      const previous = events.length;
      const finished = render();
      render();
      assert.deepEqual(events.slice(previous), moved ? [] : ['nearest']);
      assert.equal(finished.copy['aria-describedby'], 'copy-status');
      if (outcome === 'copied') {
        assert.match(finished.message, /Copied US-001/);
        assert.equal(finished.manual, undefined);
      } else {
        assert.match(finished.message, /Couldn’t copy US-001/);
        assert.equal(finished.manual.readOnly, true);
        assert.equal(finished.manual.value, 'Story\nSign-off and evidence');
        finished.manual.ref.current = {
          focus: () => events.push('focus'), select: () => events.push('select'),
          scrollIntoView: ({ block }) => events.push(block),
        };
        finished.select.onClick();
        assert.deepEqual(events.slice(-3), ['focus', 'select', 'center']);
      }
      for (const changed of [{ enabled: false }, { snapshot: 3 }]) {
        const hidden = render(changed);
        assert.equal(hidden.manual, undefined);
        assert.equal(hidden.message, '');
        assert.equal(hidden.copy['aria-describedby'], undefined);
      }
    }
  }
});

test('unavailable delivery data cannot create a manual copy or a success notice', async () => {
  const { render, events } = scenario();
  await render({ getText() { throw new Error('Cannot export'); } }).copy.onClick();
  const { manual, message } = render();
  assert.match(message, /Refresh the initiative/);
  assert.equal(manual, undefined);
  assert.deepEqual(events, ['nearest']);
});
