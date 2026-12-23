const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { loadPureTs, loadComponentTs } = require('./helpers/load-pure-ts');
const { StoryCopy } = loadComponentTs('requirements/StoryCopy.tsx', {
  react: React,
  'react/jsx-runtime': require('react/jsx-runtime'),
  './fields': { controlScrollMargins: '', inputStyle: '' },
  '@/components/ui': { Button: ({ children, disabled }) => React.createElement('button', { disabled }, children) },
});
const { RequirementCard } = loadComponentTs('requirements/RequirementCard.tsx', {
  'react/jsx-runtime': require('react/jsx-runtime'),
  './StoryCopy': { StoryCopy },
  './fields': { priorities: loadPureTs('requirement-workspace.ts').requirementPriorityLabels },
  'lucide-react': { CheckCircle2: () => null, Sparkles: () => null },
  '@/components/ui': { Button: ({ children, disabled }) => React.createElement('button', { disabled }, children) },
  '@/lib/date-time': { formatLocalDateTime: String },
});
const item = { id: 'r1', reference: 'REQ-001', title: 'Receipt', action: 'Confirm receipt', benefit: 'Track intake', actor: 'Analyst', priority: 'must', status: 'validated', quality_issues: [], evidence_quote: 'Confirm receipt.', acceptance_criteria: ['Current requirement criterion'], story: { reference: 'US-001', requirement_reference: 'REQ-001', validated_revision: 2, statement: 'As an analyst, I want a receipt.', acceptance_criteria: ['Delivery acceptance snapshot'] } };
const render = (row, canDeliver = true) => renderToStaticMarkup(React.createElement(RequirementCard, { item: row, canDeliver, sourceTitle: 'SOP', canAI: false, busy: false, pending: '', blocked: false }));
test('delivery card shows the story acceptance snapshot and its signed-off revision', () => {
  const html = render(item);
  assert.ok(html.includes('Acceptance criteria for delivery'));
  assert.ok(html.includes('Delivery acceptance snapshot'));
  assert.ok(html.includes('Signed-off revision 2'));
  assert.ok(html.includes('Copy story'));
});
test('deferred requirements retain evidence without presenting an old story for delivery', () => {
  const html = render({ ...item, priority: 'wont' });
  assert.ok(html.includes('Current requirement criterion'));
  assert.ok(!html.includes('Delivery acceptance snapshot'));
  assert.ok(!html.includes('Copy story'));
});

test('a retained story remains readable but cannot be copied while its snapshot is unavailable', () => {
  const html = render(item, false);
  assert.ok(html.includes('Delivery acceptance snapshot'));
  assert.ok(html.includes('<button disabled="">Copy story</button>'));
  assert.ok(render(item, true).includes('<button>Copy story</button>'));
});

test('AI actions identify their requirement and pass the exact opener to review navigation', () => {
  const { descendants } = require('./helpers/react-tree');
  const triggers = [];
  const card = RequirementCard({
    item, canAI: true, busy: false, onReview: button => triggers.push(button), onRefine: button => triggers.push(button),
  });
  const actions = [...descendants(card, 'div'), ...descendants(card, StoryCopy)].flatMap(node => React.Children.toArray(node.props.children))
    .filter(child => child.props?.['aria-label']?.endsWith(' · REQ-001'));
  assert.deepEqual(actions.map(action => action.props['aria-label']), ['Get AI perspective · REQ-001', 'Explore another wording · REQ-001']);
  actions.forEach(action => action.props.onClick({ currentTarget: action }));
  assert.deepEqual(triggers, actions);
});

test('only current, unblocked agreements offer creation and the pending action retains its focus target', () => {
  const { descendants } = require('./helpers/react-tree');
  for (const blocked of [true, false]) {
    for (const canDeliver of [true, false]) {
      for (const creatingStory of [true, false]) {
        const triggers = [];
        const card = RequirementCard({
          item: { ...item, story: null }, canDeliver, blocked, creatingStory,
          onCreateStory: trigger => triggers.push(trigger),
        });
        const action = descendants(card, 'div').flatMap(node => React.Children.toArray(node.props.children))
          .find(child => child.props?.['aria-label']?.includes('user story')).props;
        const enabled = canDeliver && !blocked && !creatingStory;
        assert.equal(action.disabled, !enabled && !creatingStory);
        assert.equal(action['aria-disabled'], !enabled);
        assert.equal(action['aria-busy'], creatingStory);
        assert.match(action['aria-label'], /user story · REQ-001/);
        action.onClick?.({ currentTarget: 'create' });
        assert.deepEqual(triggers, enabled ? ['create'] : []);
      }
    }
  }
});

test('decision links can focus a requirement title with its reference as the description', () => {
  const html = render(item);
  assert.match(html, /<span id="requirement-reference-r1"[^>]*>REQ-001<\/span>/);
  assert.match(html, /<h3 id="requirement-r1" aria-describedby="requirement-reference-r1" tabindex="-1"[^>]*>Receipt<\/h3>/i);
});
