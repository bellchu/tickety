const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const overviewSource = fs.readFileSync(
  path.join(__dirname, "..", "app", "page.tsx"),
  "utf8",
);

const feedbackSource = fs.readFileSync(
  path.join(__dirname, "..", "components", "ui", "Feedback.tsx"),
  "utf8",
);

test("overview keeps a decision-first source order with a linked lead queue item", () => {
  const pulse = overviewSource.indexOf('data-overview-section="operational-pulse"');
  const nextAction = overviewSource.indexOf('data-overview-section="next-action"');
  const priorityQueue = overviewSource.indexOf('data-overview-section="priority-queue"');
  const workloadContext = overviewSource.indexOf('data-overview-section="workload-context"');

  assert.ok(pulse >= 0, "operational pulse marker is present");
  assert.ok(nextAction > pulse, "next action follows the operational pulse");
  assert.ok(priorityQueue > nextAction, "next action precedes the queue in source order");
  assert.ok(workloadContext > priorityQueue, "workload context follows the queue in source order");

  assert.equal(
    overviewSource.match(/id="priority-recommendation-summary"/g)?.length,
    1,
    "the recommendation description id is unique",
  );
  assert.ok(
    (overviewSource.match(/aria-describedby=\{index === 0 \? "priority-recommendation-summary"/g)?.length ?? 0) >= 2,
    "mobile and desktop lead rows reference the shared recommendation",
  );
});

test("overview uses an adaptive decision grid and one lower-weight context surface", () => {
  assert.match(overviewSource, /xl:col-start-2 xl:row-start-1/);
  assert.match(overviewSource, /xl:col-start-1 xl:row-span-2 xl:row-start-1/);
  assert.match(overviewSource, /xl:col-start-2 xl:row-start-2/);
  assert.doesNotMatch(overviewSource, /SummaryStrip label="Supporting operations metrics"/);
  assert.doesNotMatch(overviewSource, /function MetricCard/);
  assert.match(overviewSource, /tickety-accent absolute inset-x-0 top-0 h-\[3px\]/);
});

test("overview keeps protected intelligence fail-closed before rendering it", () => {
  assert.match(
    overviewSource,
    /const priorityData = canUseIntelligence && !priorityQuery\.isError \? priorityQuery\.data : undefined/,
  );
  assert.match(
    overviewSource,
    /const slaData = canUseIntelligence && !slaQuery\.isError \? slaQuery\.data : undefined/,
  );
  assert.match(
    overviewSource,
    /usesIntelligenceQueue \? rankedQueue : selectDeterministicQueue\(tickets, 6\)/,
  );
});

test("overview uses complete server totals and a server-generated export", () => {
  assert.match(overviewSource, /api\.getDashboardSummary/);
  assert.match(overviewSource, /api\.getTicketsPage\(\{ sort: "queue", limit: 100 \}\)/);
  assert.match(overviewSource, /api\.downloadReportCsv/);
  assert.doesNotMatch(overviewSource, /function exportTickets/);
  assert.match(overviewSource, /index >= 4 && "hidden sm:block"/);
});

test("overview consolidates empty states with compact density and guarded actions", () => {
  assert.match(feedbackSource, /export interface EmptyStateProps extends StateProps/);
  assert.match(feedbackSource, /density\?: "comfortable" \| "compact"/);
  assert.match(overviewSource, /const isEmptyActiveQueue = !queueLoading && queue\.length === 0;/);
  assert.match(overviewSource, /\{!isEmptyActiveQueue && \(\s*<aside[\s\S]*?data-overview-section="next-action"/);
  assert.match(overviewSource, /isEmptyActiveQueue \? "xl:col-start-2 xl:row-start-1" : "xl:col-start-2 xl:row-start-2"/);
  assert.match(overviewSource, /<EmptyState[\s\S]*?density="compact"[\s\S]*?title="The active queue is clear"/);
  assert.match(overviewSource, /canCreateTicket && \(\s*<Button onClick=\{\(\) => setNewTicketOpen\(true\)\}/);
  assert.match(overviewSource, /inactiveCount > 0 && \(\s*<Link[\s\S]*?href="\/tickets"[\s\S]*?View all tickets/);
  assert.doesNotMatch(overviewSource, /No action suggested/);
});

test("overview stacks narrow KPI and guidance grids with readable secondary text", () => {
  assert.match(overviewSource, /grid min-w-0 grid-cols-1 divide-y divide-white\/15[\s\S]*?sm:grid-cols-3 sm:divide-x sm:divide-y-0/);
  assert.match(overviewSource, /Breached or at risk/);
  assert.match(overviewSource, /Critical priority/);
  assert.equal(
    overviewSource.match(/mt-5 grid grid-cols-1 gap-2\.5 xs:grid-cols-2/g)?.length,
    2,
    "both next-action metric grids stack on narrow screens",
  );
  assert.doesNotMatch(overviewSource, /text-\[(?:9|10|11)px\]/);
});
