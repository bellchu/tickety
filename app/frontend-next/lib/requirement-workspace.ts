import type { BusinessRequirement, RequirementSource, SourceKind, RequirementDecision, RequirementPriority, RequirementWorkspace, RequirementWorkspaceDetail } from "./requirements-types";

export const requirementPriorityLabels: Record<RequirementPriority, string> = { must: "Must have", should: "Should have", could: "Could have", wont: "Not this time" };

export const requirementSourceKindLabels: Record<SourceKind, string> = { document: "Business document", email: "Email", sop: "SOP", transcript: "Meeting transcript" };

export const requirementRequestTypeLabels: Record<RequirementWorkspace["request_type"], string> = { approved_project: "Approved project / request", enhancement: "Enhancement" };

export type DecisionFilter = "open" | "blocking" | "current" | "exploratory" | "recorded" | "all";

function searchableText(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export type SourceReviewFilter = "all" | "unreviewed" | "background" | "linked" | "unlinked";

export function filterSources(items: RequirementSource[], search: string, kind: SourceKind | "", review: SourceReviewFilter, linkedCounts: ReadonlyMap<string, number>) {
  const query = searchableText(search);
  return items.filter(item => {
    if (kind && item.kind !== kind) return false;
    const linked = Boolean(linkedCounts.get(item.id));
    const reviewed = Boolean(item.context_reviewed_at);
    if (review === "unreviewed" && (linked || reviewed)) return false;
    if (review === "background" && !reviewed) return false;
    if (review === "linked" && !linked) return false;
    if (review === "unlinked" && linked) return false;
    return !query || searchableText(item.title).includes(query);
  });
}

/** Put unresolved approval gates first, retaining recorded order within both groups. */
export function prioritizeBlockingDecisions(items: RequirementDecision[]) {
  return [...items].sort((left, right) =>
    Number(right.status === "open" && right.blocking) - Number(left.status === "open" && left.blocking),
  );
}

export function filterDecisions(items: RequirementDecision[], filter: DecisionFilter, search: string, editingId = "", requirementId = "", requirements: BusinessRequirement[] = []) {
  const query = searchableText(search);
  const related = new Map(query ? requirements.map(item => [item.id, [item.reference, item.title]]) : []);
  const current = filter === "current" ? new Set(currentScopeBlockers(requirements, items)) : null;
  function matchesStatus(item: RequirementDecision): boolean {
    switch (filter) {
      case "all": return true;
      case "current": return current?.has(item) ?? false;
      case "recorded": return item.status === "resolved";
      case "open": return item.status === "open";
      case "blocking": return item.status === "open" && item.blocking;
      case "exploratory": return item.status === "open" && !item.blocking;
    }
  }
  const matching = items.filter(item => {
    if (item.id === editingId) return true;
    if (requirementId && item.requirement_id && item.requirement_id !== requirementId) return false;
    return matchesStatus(item) && (!query || [item.question, item.owner_role, item.resolution || "", ...(related.get(item.requirement_id || "") || [])].some(value => searchableText(value).includes(query)));
  });
  // Triage open work by its effect on agreement, preserving order within each group.
  return filter === "open" ? prioritizeBlockingDecisions(matching) : matching;
}

export type RequirementFilter = "all" | "questions" | "review" | "agreed" | "delivery" | "deferred";

/** Only explicitly deferred scope can be excluded; unknown scope needs confirmation. */
export function currentScopeBlockers(items: BusinessRequirement[], decisions: RequirementDecision[] = []) {
  const deferredIds = new Set(items.filter(item => item.priority === "wont").map(item => item.id));
  return decisions.filter(item => item.status === "open" && item.blocking
    && (!item.requirement_id || !deferredIds.has(item.requirement_id)));
}

export function sourceRequirementCounts(items: BusinessRequirement[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.source_id, (counts.get(item.source_id) || 0) + 1);
  return counts;
}

export function blockedRequirementIds(items: BusinessRequirement[], decisions: RequirementDecision[] = []): Set<string> {
  const blocked = new Set<string>();
  for (const decision of decisions) {
    if (decision.status !== "open" || !decision.blocking) continue;
    if (!decision.requirement_id) return new Set(items.map(item => item.id));
    blocked.add(decision.requirement_id);
  }
  return blocked;
}

export function filterRequirements(items: BusinessRequirement[], search: string, filter: RequirementFilter, decisions: RequirementDecision[] = [], sourceId = "") {
  const query = searchableText(search);
  const blockedIds = blockedRequirementIds(items, decisions);
  return items.filter(item => {
    if (sourceId && item.source_id !== sourceId) return false;
    const blocked = blockedIds.has(item.id);
    const matchesFilter = filter === "all"
      || (filter === "deferred" && item.priority === "wont")
      || (filter === "questions" && item.priority !== "wont" && (blocked || item.quality_issues.length > 0))
      || (filter === "review" && item.priority !== "wont" && item.status === "draft" && !blocked && item.quality_issues.length === 0)
      || (filter === "agreed" && item.priority !== "wont" && item.status === "validated" && !item.story && !blocked)
      || (filter === "delivery" && item.priority !== "wont" && item.story !== null);
    if (!matchesFilter) return false;
    return !query || [item.reference, item.title, item.actor, item.action, item.benefit, item.evidence_quote,
      ...(item.acceptance_criteria || []), item.story?.reference, item.story?.title, item.story?.statement]
      .some(value => value && searchableText(value).includes(query));
  });
}

export function workspaceFocus(detail: RequirementWorkspaceDetail) {
  const items = orderRequirements(detail.requirements.filter(item => item.priority !== "wont"), "priority");
  const priorities = new Map(items.map(item => [item.id, priorityOrder[item.priority]]));
  const blockerPriority = (item: RequirementDecision) => item.requirement_id ? (priorities.get(item.requirement_id) ?? 3) : -1;
  const blockers = currentScopeBlockers(detail.requirements, detail.decisions)
    .sort((left, right) => blockerPriority(left) - blockerPriority(right));
  if (blockers.length) return {
    title: "A business answer is needed",
    reason: `${blockers.length} blocking ${blockers.length === 1 ? "question needs" : "questions need"} a recorded decision. Start with ${blockers[0].owner_role}: ${blockers[0].question}`,
    label: "Review this business question", action: "decisions" as const, decisionId: blockers[0].id,
  };
  if (!detail.sources.length) return {
    title: "Ground the business need",
    reason: "Add the material behind the request so decisions can be traced to evidence.",
    label: "Add supporting material", action: "source" as const,
  };
  const unfinished = items.filter(item => item.quality_issues.length > 0 || item.status === "draft" || !item.story);
  const nextPriority = unfinished[0]?.priority;
  const nextItems = unfinished.filter(item => item.priority === nextPriority);
  const unclear = nextItems.filter(item => item.quality_issues.length > 0);
  if (unclear.length) return {
    title: "Resolve what is still uncertain",
    reason: `${unclear[0].reference} needs clarification among the highest-priority unfinished requirements. Check its expected outcome and acceptance criteria before asking for agreement.`,
    label: "Clarify this requirement", action: "questions" as const, reference: unclear[0].reference,
  };
  const reviewable = nextItems.find(item => item.status === "draft");
  if (reviewable) return {
    title: "A business decision is ready",
    reason: `${reviewable.reference} has the essential detail and comes next by recorded business priority. Confirm it with the accountable stakeholder and record the decision.`,
    label: "Review the requirement", action: "review" as const, item: reviewable,
  };
  const agreed = nextItems.find(item => item.status === "validated" && !item.story);
  if (agreed) return {
    title: "Turn agreement into a delivery conversation",
    reason: `${agreed.reference} is signed off and comes next by recorded business priority. Create a story with the agreed scope and acceptance criteria for delivery-team review.`,
    label: "Prepare its user story", action: "story" as const, item: agreed,
  };
  const linkedSources = sourceRequirementCounts(detail.requirements);
  const unstated = detail.sources.find(source => !linkedSources.has(source.id) && !source.context_reviewed_at);
  if (unstated) return {
    title: "Explore the context you have collected",
    reason: `“${unstated.title}” has no linked requirements yet. Identify the business needs, or keep it as supporting context.`,
    label: "Explore this source", action: "gather" as const, sourceId: unstated.id,
  };
  if (!detail.requirements.length) return {
    title: "The collected context has been reviewed",
    reason: "No requirements have been captured. Add a business need when one emerges, or revisit a source as the scope changes.",
    label: "Capture a business need", action: "capture" as const,
  };
  if (!items.length) return {
    title: "The captured needs are outside this delivery scope",
    reason: "Keep their evidence for future planning. Bring a requirement back into scope when its business priority changes.",
    label: "Review deferred needs", action: "deferred" as const,
  };
  return {
    title: "Ready for a delivery review",
    reason: "The current requirements have signed-off stories. Export the brief for estimation and planning, or add new evidence if the business need changes.",
    label: "Export the business brief", action: "export" as const,
  };
}

export function reviewUnavailableReason(reviewed: BusinessRequirement, current: BusinessRequirement | undefined, blocked: boolean): string | null {
  if (!current) return "This requirement is no longer available. Your review note has been kept.";
  if (current.revision !== reviewed.revision) return `The requirement has changed to revision ${current.revision}. Your note is kept; review the current version before signing off.`;
  if (current.priority === "wont") return "This requirement is outside the current delivery scope.";
  if (current.status !== "draft") return "This requirement has already been signed off.";
  if (blocked) return "Resolve the blocking business questions before signing off.";
  if (current.quality_issues.length) return "Clarify the requirement's open quality issues before signing off.";
  return null;
}

export type RequirementOrder = "recorded" | "priority";
const priorityOrder = { must: 0, should: 1, could: 2, wont: 3 };
export function orderRequirements(items: BusinessRequirement[], order: RequirementOrder) {
  return order === "priority" ? [...items].sort((left, right) => priorityOrder[left.priority] - priorityOrder[right.priority]) : items;
}

export const requirementBatchSize = 20;

export function requirementListKey(search: string, filter: RequirementFilter, order: RequirementOrder, sourceFilter: string) {
  return JSON.stringify([search, filter, order, sourceFilter]);
}

export function requirementDestination(detail: RequirementWorkspaceDetail, id: string, order: RequirementOrder, target: "requirement" | "story") {
  const item = detail.requirements.find(row => row.id === id);
  const search = target === "story" ? item?.story?.reference : item?.reference;
  if (!search) return null;
  const filter = target === "story" ? "delivery" : "all";
  const matches = orderRequirements(filterRequirements(detail.requirements, search, filter, detail.decisions), order);
  const index = matches.findIndex(row => row.id === id);
  if (index < 0) return null;
  const limit = (Math.floor(index / requirementBatchSize) + 1) * requirementBatchSize;
  return {
    filters: { search, filter, sourceFilter: "" } as const,
    window: { key: requirementListKey(search, filter, order, ""), limit },
  };
}

/** AI findings remain actionable only for the exact saved snapshots reviewed. */
export function requirementSnapshotsCurrent(
  snapshots: { id: string; revision: number }[],
  items: { id: string; revision: number }[],
): boolean {
  const revisions = new Map(items.map(item => [item.id, item.revision]));
  return snapshots.every(snapshot => revisions.get(snapshot.id) === snapshot.revision);
}

export function decisionWindow(items: RequirementDecision[], limit: number, editingId = "") {
  return items.filter((item, index) => index < limit || item.id === editingId);
}

export function decisionRegisterPage(matches: RequirementDecision[], limit: number, editing?: RequirementDecision) {
  const records = decisionWindow(matches, limit, editing?.id);
  const shown = records.length;
  const outside = Boolean(editing && !records.some(item => item.id === editing.id));
  if (outside && editing) records.push(editing);
  const next = matches[limit]?.id === editing?.id ? limit + 1 : limit;
  return { records, shown, outside, nextId: matches[next]?.id };
}
