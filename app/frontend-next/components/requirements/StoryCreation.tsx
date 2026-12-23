"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import type { BusinessRequirement, RequirementWorkspaceDetail } from "@/lib/requirements-types";

type Origin = "card" | "suggestion";
type Snapshot = { dataUpdatedAt: number; data?: RequirementWorkspaceDetail; isError: boolean };
type Request = { id: string; reference: string; origin: Origin };
type Result = Request & { snapshot: number; message: string; story?: string };

export function useStoryCreation(workspaceId: string, snapshot: number, refresh: () => Promise<Snapshot>) {
  const [request, setRequest] = useState<Request | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const inFlight = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);

  async function reload(): Promise<Snapshot> {
    try {
      return await refresh();
    } catch {
      return { isError: true, dataUpdatedAt: snapshot };
    }
  }

  async function create(item: BusinessRequirement, origin: Origin, trigger: HTMLButtonElement) {
    if (request || inFlight.current || item.story || item.status !== "validated" || item.priority === "wont") return;
    const action = { id: item.id, reference: item.reference, origin };
    inFlight.current = true;
    opener.current = trigger;
    setRequest(action);
    setResult(null);
    try {
      const saved = await api.createRequirementStory(workspaceId, item);
      const updated = await reload();
      const current = updated.data?.requirements.find(row => row.id === item.id);
      const story = !updated.isError && current?.story && current.status === "validated" && current.priority !== "wont"
        && current.revision === saved.revision && current.story.reference === saved.story?.reference
        && current.story.validated_revision === item.revision ? current.story.reference : undefined;
      const message = story ? `Created ${story} for ${item.reference}.`
        : updated.isError ? "Story saved. Refresh the initiative to see the latest work."
        : "The requirement changed after saving. Review the latest version before delivery.";
      setResult({ ...action, snapshot: updated.dataUpdatedAt, message, story });
    } catch (error) {
      const version = error instanceof APIError && error.status === 409 ? (await reload()).dataUpdatedAt : snapshot;
      setResult({ ...action, snapshot: version, message: requirementErrorMessage(error) });
    } finally {
      inFlight.current = false;
      setRequest(null);
    }
  }

  function resultRef(node: HTMLDivElement | null) {
    const trigger = opener.current;
    if (!node || !trigger) return;
    opener.current = null;
    const { activeElement, body } = node.ownerDocument;
    if (activeElement !== trigger && activeElement !== body) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "center" });
  }

  return { create, request, dismiss: () => setResult(null), result: result?.snapshot === snapshot ? result : null, resultRef };
}

export function StoryResult({ result, resultRef, onView }: {
  result: Result;
  resultRef: (node: HTMLDivElement | null) => void;
  onView?: () => void;
}) {
  return (
    <div ref={resultRef} tabIndex={-1} role={result.story ? "status" : "alert"}
      className={`flex scroll-mt-20 scroll-mb-4 flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm [overflow-wrap:anywhere] lg:scroll-mt-5 ${result.story ? "border-moss-500/30 bg-moss-500/10 text-moss-700" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      <p>{result.story ? result.message : `${result.reference} · ${result.message}`}</p>
      {result.story && onView && <Button size="sm" variant="secondary" onClick={onView}>View {result.story}</Button>}
    </div>
  );
}
