const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const { descendants } = require('./helpers/react-tree');
const { QueryClient } = require('@tanstack/react-query');
const { loadPureTs, loadComponentTs } = require('./helpers/load-pure-ts');
const drafts = loadPureTs('requirement-editor-cache.ts');

class APIError extends Error {
  status = 409;
}

function intake(client, addRequirementSource = async () => {}) {
  const state = [];
  let cursor = 0, preparations = 0;
  let finish, fail;
  const request = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  const dependencies = {
    'lucide-react': { Plus: 'svg', ChevronUp: 'svg' },
    './BoundedText': loadComponentTs('requirements/BoundedText.tsx', {
      'react/jsx-runtime': require('react/jsx-runtime'), '@/lib/requirement-text': loadPureTs('requirement-text.ts'),
    }),
    react: {
      ...React,
      useRef: current => {
        const index = cursor++;
        return state[index] ??= { current };
      },
      useMemo: compute => compute(),
      useState: initial => {
        const index = cursor++;
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], value => { state[index] = value; }];
      },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@tanstack/react-query': { useQueryClient: () => client },
    '@/lib/requirement-text': loadPureTs('requirement-text.ts'),
    '@/lib/requirement-source-import': { prepareRequirementSource: () => { preparations++; return request; } },
    '@/lib/requirement-errors': { requirementErrorMessage: String },
    '@/lib/requirement-editor-cache': drafts,
    '@/lib/api': { api: { addRequirementSource }, APIError }, '@/components/ui': { Button: 'button', ConfirmDialog: 'dialog' },
    './fields': { Field: 'label', inputStyle: '', panelStyle: '', kinds: {} },
  };
  const { SourceIntakeForm } = loadComponentTs('requirements/SourceIntakeForm.tsx', dependencies);
  const render = (options = {}) => {
    cursor = 0;
    return SourceIntakeForm({
      workspaceId: 'w1', userId: 'owner', sourceNames: new Map([['a', 'Original']]), unexploredCount: 1, open: true,
      headingRef: { current: null }, pending: '', onRefresh: async () => {}, onPendingChange() {}, onSaved() {}, onOpenChange() {}, ...options,
    });
  };
  return {
    render,
    get preparations() { return preparations; },
    select() { descendants(render(), 'input').find(node => node.props.type === 'file').props.onChange({ target: { files: [{ name: 'source.pdf' }], value: 'source.pdf' } }); },
    replacement() { return descendants(render(), 'dialog').find(node => node.props.title === 'Replace unsaved source material?'); },
    async finish(result) { if (result instanceof Error) fail(result); else finish(result); await new Promise(setImmediate); },
  };
}
function pendingImport(client) {
  const form = intake(client);
  form.select();
  if (form.replacement().props.open) form.replacement().props.onConfirm();
  return form.finish;
}

const preview = { title: 'Imported interview', kind: 'document', content: 'A complete extracted interview.', warnings: ['Images omitted'] };
test('completed import survives navigation even when its component no longer renders', async () => {
  const client = new QueryClient();
  try {
    const finish = pendingImport(client);
    await finish(preview);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), preview);
    assert.equal(drafts.readRequirementSourceDraft(client, 'other', 'w1'), undefined);
  } finally { client.clear(); }
});
test('a late import cannot replace a newer source draft', async () => {
  const client = new QueryClient();
  try {
    const finish = pendingImport(client);
    const newer = { ...preview, title: 'Newer handwritten material' };
    drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', newer);
    await finish(preview);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), newer);
  } finally { client.clear(); }
});

test('sign-out cache clearing prevents a late import from recreating the source draft', async () => {
  const client = new QueryClient();
  try {
    const finish = pendingImport(client);
    client.clear();
    await finish(preview);
    assert.equal(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), undefined);
  } finally { client.clear(); }
});

test('failed imports restore the previous draft and remove an empty pending placeholder', async () => {
  for (const original of [undefined, preview]) {
    const client = new QueryClient();
    try {
      if (original) drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', original);
      const finish = pendingImport(client);
      await finish(new Error('Unable to extract this document'));
      assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), original);
    } finally { client.clear(); }
  }
});


test('replacing unsaved source material waits for confirmation and cancellation keeps the draft', async () => {
  const client = new QueryClient();
  const original = { ...preview, title: 'Manually reviewed interview' };
  try {
    drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', original);
    const form = intake(client);
    form.select();
    assert.equal(form.replacement().props.open, true);
    assert.equal(form.preparations, 0, 'no file extraction or upload before the choice');
    form.replacement().props.onOpenChange(false);
    assert.equal(form.replacement().props.open, false);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), original);
    assert.equal(descendants(form.render(), 'textarea')[0].props.value, original.content);
    form.select();
    form.replacement().props.onConfirm();
    assert.equal(form.preparations, 1);
    assert.equal(form.replacement().props.open, false);
    await form.finish(preview);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), preview);
    assert.equal(descendants(form.render(), 'textarea')[0].props.value, preview.content);
  } finally { client.clear(); }
});

test('the first source always has a focus target and no redundant disclosure control', () => {
  const client = new QueryClient();
  try {
    const form = intake(client);
    for (const open of [true, false]) {
      const headingRef = { current: null };
      const tree = form.render({ open, headingRef, sourceNames: new Map(), unexploredCount: 0 });
      const heading = descendants(tree, 'h2').find(node => node.props.children === 'Add supporting material');
      assert.equal(heading.props.tabIndex, -1);
      assert.equal(heading.props.ref, headingRef);
      assert.equal(descendants(tree, 'button').filter(node => node.props['aria-controls']).length, 0);
      assert.equal(descendants(tree, 'form').length, 1);
    }
  } finally { client.clear(); }
});

test('source disclosure exposes its state, retains unsaved work and restores the same editor', () => {
  const client = new QueryClient();
  let open = false;
  try {
    const form = intake(client);
    for (const [expanded, label] of [[false, 'Add source'], [true, 'Hide form'], [false, 'Resume draft'], [true, 'Hide form']]) {
      const tree = form.render({ open, onOpenChange: value => { open = value; } });
      const toggle = descendants(tree, 'button').find(node => node.props['aria-controls']);
      assert.equal(toggle.props['aria-expanded'], expanded);
      assert.equal(toggle.props.children, label);
      const region = descendants(tree, 'div').find(node => node.props.id === toggle.props['aria-controls']);
      assert.equal(region.props.hidden, !expanded);
      if (expanded) {
        const field = descendants(region, 'textarea')[0];
        field.props.onChange({ target: { value: 'Keep this source draft.' } });
      }
      toggle.props.onClick();
    }
    const closed = form.render({ open });
    assert.ok(descendants(closed, 'p').some(node => node.props.children === 'Unsaved source draft'));
    assert.equal(descendants(form.render(), 'textarea')[0].props.value, 'Keep this source draft.');
  } finally { client.clear(); }
});

test('file and text fields describe their own limits', () => {
  const client = new QueryClient();
  try {
    const tree = intake(client).render();
    const file = descendants(tree, 'input').find(node => node.props.type === 'file');
    const text = descendants(tree, 'textarea')[0];
    for (const [field, hint] of [[file, '400 KB'], [text, '100,000 characters']]) {
      const ids = field.props['aria-describedby'].split(' ');
      const messages = ids.map(id => descendants(tree, 'p').find(node => node.props.id === id).props.children);
      assert.ok(messages.join(' ').includes(hint));
    }
  } finally { client.clear(); }
});

function focusTarget() {
  const events = [];
  return {
    events,
    focus: () => events.push('focus'),
    scrollIntoView: ({ block }) => events.push(block),
  };
}

test('import feedback keeps keyboard focus through success and failure unless the user moved away', async () => {
  for (const outcome of [preview, new Error('Invalid source')]) {
    for (const moved of [false, true]) {
      const client = new QueryClient();
      try {
        const form = intake(client);
        form.select();
        const waiting = descendants(form.render(), 'p').find(p => p.props.role === 'status');
        const target = focusTarget();
        waiting.props.ref(target);
        assert.deepEqual(target.events, ['focus', 'center']);
        if (moved) waiting.props.onBlur();
        await form.finish(outcome);
        const role = outcome === preview ? 'status' : 'alert';
        const result = descendants(form.render(), 'p').find(p => p.props.role === role && p.props.tabIndex === -1);
        const next = focusTarget();
        result.props.ref(next);
        result.props.ref(next);
        assert.deepEqual(next.events, moved ? [] : ['focus', 'center']);
        assert.equal(descendants(form.render(), 'textarea')[0].props.value, outcome === preview ? preview.content : '');
      } finally { client.clear(); }
    }
  }
});

test('source edits survive navigation immediately and discard returns to the file control only once', () => {
  const client = new QueryClient();
  try {
    const form = intake(client);
    descendants(form.render(), 'textarea')[0].props.onChange({ target: { value: 'An unsaved interview' } });
    descendants(form.render(), 'select')[0].props.onChange({ target: { value: 'transcript' } });
    const draft = drafts.readRequirementSourceDraft(client, 'owner', 'w1');
    assert.deepEqual(draft, { title: '', kind: 'transcript', content: 'An unsaved interview', warnings: [] });
    const trigger = descendants(form.render(), 'button').find(node => node.props.children === 'Discard source draft');
    trigger.props.onClick();
    const dialog = () => descendants(form.render(), 'dialog').find(node => node.props.title === 'Discard source draft?');
    dialog().props.onOpenChange(false);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), draft);
    trigger.props.onClick();
    dialog().props.onConfirm();
    assert.equal(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), undefined);
    const file = descendants(form.render(), 'input').find(node => node.props.type === 'file');
    const target = focusTarget();
    file.props.ref(target);
    file.props.ref(target);
    assert.deepEqual(target.events, ['focus', 'center']);
  } finally { client.clear(); }
});

test('a failed import cannot reintroduce a message after the tab draft was cleared', async () => {
  const client = new QueryClient();
  try {
    const form = intake(client);
    form.select();
    client.clear();
    await form.finish(new Error('Sign-out happened during preview'));
    assert.equal(descendants(form.render(), 'p').some(node => node.props.role === 'alert'), false);
    assert.equal(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), undefined);
  } finally { client.clear(); }
});

test('an overlong imported title stays editable with its own Unicode-aware correction', async () => {
  const client = new QueryClient();
  try {
    const form = intake(client);
    form.select();
    const title = '😀'.repeat(201);
    await form.finish({ ...preview, title });
    const titleField = () => descendants(form.render(), 'label').find(node => node.props.label === 'Source title').props.children;
    assert.equal(titleField().props.value, title);
    const hint = titleField().props['aria-describedby'];
    assert.ok(hint);
    assert.ok(descendants(form.render(), 'p').some(p => p.props.id === hint && p.props.children.includes('200')));
    titleField().props.onChange({ target: { value: '😀'.repeat(200) } });
    assert.equal(titleField().props['aria-describedby'], undefined);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), { ...preview, title: '😀'.repeat(200) });
  } finally { client.clear(); }
});

function submit(form, options) {
  return descendants(form.render(options), 'form')[0].props.onSubmit({ preventDefault() {} });
}

function feedback(form, options) {
  return descendants(form.render(options), 'div').find(node => node.props['aria-atomic'] === 'true');
}

test('source saves guard the draft and pending boundary across every response and refresh outcome', async () => {
  for (const result of ['saved', 'reused', 'invalid', 'conflict']) {
    for (const failedRefresh of [true, false]) {
      const client = new QueryClient();
      const events = [];
      const accepted = ['saved', 'reused'].includes(result);
      const saved = { id: 'a', title: 'Original', reused: result === 'reused' };
      try {
        drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', preview);
        const form = intake(client, async (workspace, payload) => {
          assert.equal(workspace, 'w1');
          assert.deepEqual(payload, { title: preview.title, content: preview.content, kind: preview.kind });
          events.push('submit');
          if (result === 'invalid') throw new Error('Bad title');
          if (result === 'conflict') throw new APIError('Changed');
          return saved;
        });
        const options = {
          onPendingChange: next => events.push(next),
          onSaved: id => events.push(id),
          onRefresh: async () => {
            events.push('refresh');
            if (failedRefresh) throw new Error('Offline');
          },
          onRead: id => events.push('read '+id),
        };
        const request = submit(form, options);
        const working = feedback(form, options);
        assert.equal(working.props.role, 'status');
        const target = focusTarget();
        working.props.ref(target);
        const other = focusTarget();
        other.ownerDocument = { activeElement: target };
        await request;
        const response = feedback(form, options);
        response.props.ref(other);
        assert.deepEqual(target.events, ['focus', 'start']);
        assert.deepEqual(other.events, []);
        assert.deepEqual(events, [true, 'submit', ...(accepted ? ['a'] : []), ...(result !== 'invalid' ? ['refresh'] : []), false]);
        assert.equal(response.props.role, accepted ? 'status' : 'alert');
        assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), accepted ? undefined : preview);
        if (!accepted) {
          assert.equal(descendants(response, 'a')[0].props.href, '#source-title');
        } else if (!failedRefresh) {
          descendants(response, 'button')[0].props.onClick();
          assert.equal(events.at(-1), 'read a');
        } else {
          assert.equal(descendants(response, 'button')[0].props.children, 'Refresh initiative');
        }
      } finally { client.clear(); }
    }
  }
});

test('a late source save cannot replace a newer draft or reopen the saved source', async () => {
  const client = new QueryClient();
  try {
    drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', preview);
    const newer = { ...preview, title: 'Fresh notes' };
    const form = intake(client, async () => {
      drafts.rememberRequirementSourceDraft(client, 'owner', 'w1', newer);
      return { id: 'old', title: preview.title };
    });
    let revealed = false;
    await submit(form, { onSaved: () => { revealed = true; } });
    assert.equal(revealed, false);
    assert.equal(feedback(form), undefined);
    assert.deepEqual(drafts.readRequirementSourceDraft(client, 'owner', 'w1'), newer);
  } finally { client.clear(); }
});
