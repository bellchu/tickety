"use client";

import { useRef } from "react";
import { ArrowLeft, ChevronDown, Download } from "lucide-react";
import { keepControlInView } from "./fields";
import { PageHeader } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { requirementRequestTypeLabels } from "@/lib/requirement-workspace";
import type { RequirementWorkspaceDetail } from "@/lib/requirements-types";

interface InitiativeHeaderProps {
  detail?: RequirementWorkspaceDetail;
  deliveryReady: number;
  error: Error | null;
  fetching: boolean;
  saving: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onExport?: () => void;
}

function loadError(error: Error) {
  if ("status" in error && typeof error.status === "number" && error.status >= 500) {
    return "The service is temporarily unavailable. Try again in a moment.";
  }
  return requirementErrorMessage(error);
}

function objectiveDescription(objective: string) {
  const text = <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{objective}</p>;
  const characters = Array.from(objective);
  if (characters.length <= 160 && objective.split(/\r?\n/).length <= 3) return text;
  return (
    <details className="group">
      <summary className="scroll-mt-24 scroll-mb-4 cursor-pointer list-none rounded-md lg:scroll-mt-8 [&::-webkit-details-marker]:hidden">
        <span className="line-clamp-3 [overflow-wrap:anywhere] group-open:hidden">
          {characters.slice(0, 120).join("").trimEnd()}{characters.length > 120 && "…"}
        </span>
        <span className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-clay-700 sm:min-h-8">
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
          <span className="group-open:hidden">Read full objective</span>
          <span className="hidden group-open:inline">Collapse objective</span>
        </span>
      </summary>
      {text}
    </details>
  );
}

export function InitiativeHeader({ detail, deliveryReady, error, fetching, saving, onBack, onRefresh, onExport }: InitiativeHeaderProps) {
  const title = useRef<HTMLSpanElement>(null);
  const refreshRequested = useRef(false);
  const count = detail?.requirements.length ?? 0;
  const failure = error && !fetching ? loadError(error) : null;
  const feedback = fetching ? "Refreshing saved work… Your unsaved drafts are kept."
    : failure ? `Showing previously loaded work. Refresh before exporting, creating or copying stories. ${failure}` : null;

  function refreshRef(button: HTMLButtonElement | null) {
    if (!button || fetching || !refreshRequested.current) return;
    refreshRequested.current = false;
    if (button.ownerDocument.activeElement === button) button.scrollIntoView({ block: "nearest" });
  }

  function retry() {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start" });
    onRefresh();
  }

  return <>
    <Button variant="ghost" leadingIcon={<ArrowLeft size={16} />} onClick={onBack}>
      {detail ? "All initiatives" : "Back to initiatives"}
    </Button>
    <div className="space-y-3" onFocus={keepControlInView}>
      <PageHeader
        eyebrow={detail ? requirementRequestTypeLabels[detail.workspace.request_type] : "Business workspace"}
        title={
          <span ref={title} aria-live="polite" tabIndex={-1} className="block scroll-mt-20 rounded-md lg:scroll-mt-5">
            {detail ? detail.workspace.title : failure ? "Couldn’t load initiative" : "Loading initiative…"}
          </span>
        }
        description={detail ? objectiveDescription(detail.workspace.objective) : failure}
        meta={detail && <div className="flex flex-wrap gap-x-3 gap-y-1 font-medium tabular-nums text-ink-600">
          <span>{count} {count === 1 ? "requirement" : "requirements"}</span>
          <span className="border-l border-linen-500 pl-3">{deliveryReady} ready for delivery</span>
        </div>}
        actions={detail ? <div className="flex max-w-full flex-wrap gap-2">
          <Button
            ref={refreshRef}
            variant="ghost"
            className="min-h-11 min-w-32 flex-1 scroll-mt-20 scroll-mb-40 aria-disabled:cursor-wait"
            disabled={saving}
            aria-busy={fetching}
            aria-disabled={saving || fetching}
            aria-describedby={feedback ? "initiative-refresh" : undefined}
            onClick={saving || fetching ? undefined : event => {
              refreshRequested.current = true;
              event.currentTarget.scrollIntoView({ block: "nearest" });
              onRefresh();
            }}
          >
            {fetching ? "Refreshing…" : "Refresh"}
          </Button>
          <Button className="min-h-11 flex-auto scroll-mt-20 scroll-mb-4" variant="secondary" disabled={!onExport} leadingIcon={<Download size={16} />} onClick={onExport}>
            Export BRD
          </Button>
        </div> : failure && <Button className="min-h-11" onClick={retry}>Retry loading initiative</Button>}
      />
      {detail && feedback && <p
        id="initiative-refresh"
        role="status"
        className={failure ? "rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" : "text-sm text-ink-500"}
      >{feedback}</p>}
    </div>
  </>;
}
