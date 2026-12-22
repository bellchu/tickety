const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

test("agent routes expose trustworthy loading, identity, and account recovery states", () => {
  const route = read("app", "agent", "page.tsx");
  const roster = read("app", "agents", "page.tsx");

  assert.match(route, /aria-busy="true" aria-label="Loading agent workspace"/);
  assert.match(roster, /const hasIdentitySnapshot = identityLinksQuery\.data !== undefined/);
  assert.match(roster, /disabled=\{!hasIdentitySnapshot\}/);
  assert.match(roster, /aria-label=\{`Reactivate \$\{user.name\}/);
  assert.match(roster, /aria-label=\{`Purge \$\{user.name\}/);
  assert.match(roster, /type="submit" form=\{formId\}/);
  assert.match(roster, /<form id=\{formId\}/);
  assert.match(roster, /function useAgentSearch\(\)[\s\S]*agentSearch\(search, debouncedSearch\)[\s\S]*setDebouncedSearch\(term\), 300/);
  assert.match(roster, /function WorkIdentityDialog[\s\S]*= useAgentSearch\(\);/);
  assert.match(roster, /unlinkedOnly: true, search: debouncedSearch, limit: 200/);
  assert.match(roster, /enabled: !searchError && !searchPending/);
  assert.match(roster, /externalQuery\.data\.has_more/);
  assert.match(roster, /api\.getUsersPage\(\{/);
  assert.match(roster, /isActive: true,[\s\S]*limit: USER_PAGE_SIZE/);
  assert.match(roster, /isActive: false,[\s\S]*limit: USER_PAGE_SIZE/);
  assert.match(roster, /getAgentIdentityLinks\(visibleUserIds\)/);
  assert.match(roster, /usersQuery\.fetchNextPage\(\)/);
  assert.match(roster, /inactiveUsersQuery\.fetchNextPage\(\)/);
});

test("admin status routes distinguish access failures and preserve verified snapshots", () => {
  const overview = read("app", "settings", "status", "page.tsx");
  const ai = read("app", "settings", "ai-status", "page.tsx");
  const sync = read("app", "settings", "sync", "page.tsx");

  assert.match(overview, /Status access could not be checked/);
  assert.match(overview, /const refreshableQueries = \[readinessQuery, versionQuery,/);
  assert.match(overview, /const applicationUnavailable = Boolean\(readinessQuery\.error\)/);
  assert.match(overview, /const buildUnavailable = Boolean\(versionQuery\.error\)/);
  assert.match(overview, /buildUnavailable \? "Unavailable"/);

  assert.match(ai, /AI status access could not be checked/);
  assert.match(ai, /const lastPageOffset = totalTasks === 0/);
  assert.match(ai, /The last verified snapshot remains visible/);
  assert.match(ai, /role="group" aria-label="AI task status views"/);
  assert.match(ai, /aria-pressed=\{view === item\.value\}/);
  assert.doesNotMatch(ai, /role="tab"/);

  assert.match(sync, /Sync access could not be checked/);
  assert.match(sync, /statusQuery\.dataUpdatedAt/);
  assert.match(sync, /newest \$\{status\.automatic_fetch_days\} days download first/);
  assert.match(sync, /Background history/);
  assert.match(sync, /provider inventory exhausted/);
  assert.match(sync, /provider_timestamp_repair_pending/);
  assert.match(sync, /provider_timestamp_repair_days/);
  assert.match(sync, /Waiting for operational repair/);
  assert.match(sync, /required ticket stats and requester context are included/);
  assert.doesNotMatch(sync, /resource embeds are excluded from discovery/);
  assert.match(sync, /disabled=\{syncBusy\}/);
  assert.match(sync, /The last verified provider snapshot remains visible/);
});

test("dense personal and team routes disclose detail without weakening accessibility", () => {
  const leaderboard = read("app", "leaderboard", "page.tsx");
  const profile = read("app", "profile", "page.tsx");

  assert.match(leaderboard, /const VISIBLE_STANDINGS = 10/);
  assert.match(leaderboard, /people\.slice\(0, VISIBLE_STANDINGS\)/);
  assert.match(leaderboard, /Show \{remainingPeople\.length\.toLocaleString\(\)\} more/);
  assert.match(leaderboard, /aria-label=\{`Rank \$\{rank\}`\}/);

  assert.match(profile, /aria-label="Loading recognitions"/);
  assert.match(profile, /aria-hidden="true" className="grid h-16/);
  assert.match(profile, /filter\(\(key\) => ALL_RECOGNITION_KEYS\.includes\(key\)\)/);
  assert.doesNotMatch(profile, /opacity-70/);
  assert.doesNotMatch(profile, /MomentumCounter/);
});

test("ticket creation remains fail-closed when its access check fails", () => {
  const tickets = read("app", "tickets", "page.tsx");

  const list = read("components", "ticket", "TicketList.tsx");
  assert.match(tickets, /const canBulk = !meQuery\.isError && canCreateTickets\(meQuery\.data\)/);
  assert.match(tickets, /Ticket controls unavailable/);
  assert.match(tickets, /key=\{JSON\.stringify\(\[account, canBulk\]\)\}/);
  assert.match(list, /canBulk && <NewTicketModal/);
  assert.match(list, /const onCreate = canBulk \? .* : undefined/);
});
