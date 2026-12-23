const test = require('node:test');
const assert = require('node:assert/strict');
const { loadComponentTs, loadPureTs } = require('./helpers/load-pure-ts');
const { descendants } = require('./helpers/react-tree');

const item = { id: 'r', reference: 'REQ-003', priority: 'should', revision: 4, status: 'validated' };
const saved = { ...item, revision: 5, story: { reference: 'US-003', validated_revision: 4 } };
class APIError extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

function scenario() {
  const values = [];
  const writes = [];
  const events = [];
  const response = Promise.withResolvers();
  const refresh = Promise.withResolvers();
  let cursor;
  const { useStoryCreation, StoryResult } = loadComponentTs('requirements/StoryCreation.tsx', {
    react: {
      useRef: current => values[cursor++] ??= { current },
      useState(initial) {
        const index = cursor++;
        if (!(index in values)) values[index] = initial;
        return [values[index], next => { values[index] = next; }];
      },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@/components/ui': { Button: 'button' },
    '@/lib/requirement-errors': loadPureTs('requirement-errors.ts'),
    '@/lib/api': { APIError, api: { createRequirementStory: (...args) => { writes.push(args); return response.promise; } } },
  });
  function CreationHarness(version = 1) {
    cursor = 0;
    return useStoryCreation('work', version, () => {
      events.push('refresh');
      return refresh.promise;
    });
  }
  return { render: CreationHarness, StoryResult, response, refresh, writes, events };
}

test('creation waits for a matching delivery snapshot, ignores duplicate input and respects moved focus', async () => {
  for (const origin of ['card', 'suggestion']) {
    for (const active of ['trigger', 'body', 'search']) {
      const { render, response, refresh, writes, events, StoryResult } = scenario();
      const first = render();
      const pending = first.create(item, origin, 'trigger');
      await first.create(item, origin, 'trigger');
      assert.equal(render().request.origin, origin);
      response.resolve(saved);
      await Promise.resolve();
      assert.deepEqual(events, ['refresh']);
      assert.equal(render().result, null);
      await render().create(item, 'suggestion', 'another');
      assert.deepEqual(writes, [['work', item]]);
      refresh.resolve({ dataUpdatedAt: 2, data: { requirements: [saved] } });
      await pending;
      assert.equal(render(1).result, null);
      const ready = render(2);
      assert.equal(ready.request, null);
      assert.equal(ready.result.story, 'US-003');
      assert.match(ready.result.message, /US-003 for REQ-003/);
      const output = StoryResult({ ...ready, onView: () => events.push('view') });
      assert.equal(output.props.role, 'status');
      const target = {
        ownerDocument: { activeElement: active, body: 'body' },
        focus: () => events.push('focus'), scrollIntoView: ({ block }) => events.push(block),
      };
      output.props.ref(target);
      render(2).resultRef(target);
      assert.deepEqual(events, active === 'search' ? ['refresh'] : ['refresh', 'focus', 'center']);
      descendants(output, 'button')[0].props.onClick();
      assert.equal(events.at(-1), 'view');
      assert.equal(render(3).result, null);
      ready.dismiss();
      assert.equal(render(2).result, null);
    }
  }
});

test('stale, removed, deferred and superseded stories cannot become delivery links', async () => {
  for (const row of [
    null, { ...saved, id: 'other' }, { ...saved, revision: 6 }, { ...saved, priority: 'wont' },
    { ...saved, status: 'draft' }, { ...saved, story: null },
    { ...saved, story: { ...saved.story, reference: 'US-004' } },
    { ...saved, story: { ...saved.story, validated_revision: 6 } },
    'failed', 'rejected',
  ]) {
    const { render, response, refresh, StoryResult } = scenario();
    const pending = render().create(item, 'card', 'trigger');
    response.resolve(saved);
    if (row === 'rejected') refresh.reject(new Error('private service detail'));
    else refresh.resolve({ dataUpdatedAt: 1, isError: row === 'failed', data: { requirements: row ? [row] : [] } });
    await pending;
    const completed = render();
    assert.equal(completed.request, null);
    assert.equal(completed.result.story, undefined);
    assert.match(completed.result.message, typeof row === 'string' ? /Story saved. Refresh/ : /changed after saving/);
    const output = StoryResult({ ...completed, onView() {} });
    assert.equal(output.props.role, 'alert');
    assert.equal(descendants(output, 'button').length, 0);
  }
});

test('failed creation translates provider errors and refreshes conflicts once without replay', async () => {
  for (const code of [409, 503]) {
    const { render, events, writes, response, refresh } = scenario();
    const pending = render().create(item, 'suggestion', 'trigger');
    response.reject(new APIError(code, code === 409 ? 'Resolve the blocker' : 'Private service detail'));
    refresh.resolve({ dataUpdatedAt: 2 });
    await pending;
    const completed = render(code === 409 ? 2 : 1);
    assert.equal(completed.request, null);
    assert.equal(completed.result.story, undefined);
    assert.match(completed.result.message, code === 409 ? /Resolve the blocker/ : /temporarily unavailable/);
    assert.equal(writes.length, 1);
    assert.deepEqual(events, code === 409 ? ['refresh'] : []);
  }
});

test('draft, deferred and already prepared requirements cannot be submitted', async () => {
  const { render, writes } = scenario();
  for (const row of [saved, { ...item, status: 'draft' }, { ...item, priority: 'wont' }]) {
    await render().create(row, 'card', 'trigger');
  }
  assert.deepEqual(writes, []);
  assert.equal(render().request, null);
});
