"use client";

import { useRef } from "react";
import { ArrowLeft, Download } from "lucide-react";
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

export function InitiativeHeader({ detail, deliveryReady, error, fetching, saving, onBack, onRefresh, onExport }: InitiativeHeaderProps) {
  const title = useRef<HTMLSpanElement>(null);
  const failure = error && !fetching ? loadError(error) : null;
  const feedback = fetching ? "Refreshing saved work… Your unsaved drafts are kept."
    : failure ? `Showing previously loaded work. Refresh before exporting or copying stories. ${failure}` : null;

  function retry() {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start" });
    onRefresh();
  }

  return <>
    <Button variant="ghost" leadingIcon={<ArrowLeft size={16} />} onClick={onBack}>
      {detail ? "All initiatives" : "Back to initiatives"}
    </Button>
    <div className="space-y-3">
      <PageHeader
        eyebrow="Business workspace"
        title={
          <span ref={title} aria-live="polite" tabIndex={-1} className="block scroll-mt-20 rounded-md lg:scroll-mt-5">
            {detail ? detail.workspace.title : failure ? "Couldn’t load initiative" : "Loading initiative…"}
          </span>
        }
        description={detail ? detail.workspace.objective : failure}
        meta={detail && `${requirementRequestTypeLabels[detail.workspace.request_type]} · ${detail.requirements.length} requirements · ${deliveryReady} delivery ready`}
        actions={detail ? <>
          <Button
            variant="ghost"
            className="min-h-11 min-w-32 scroll-mt-20 scroll-mb-40 aria-disabled:cursor-wait"
            disabled={saving}
            aria-busy={fetching}
            aria-disabled={saving || fetching}
            aria-describedby={feedback ? "initiative-refresh" : undefined}
            onClick={saving || fetching ? undefined : event => {
              event.currentTarget.scrollIntoView({ block: "nearest" });
              onRefresh();
            }}
          >
            {fetching ? "Refreshing…" : "Refresh"}
          </Button>
          <Button className="min-h-11" variant="secondary" disabled={!onExport} leadingIcon={<Download size={16} />} onClick={onExport}>
            Export BRD
          </Button>
        </> : failure && <Button className="min-h-11" onClick={retry}>Retry loading initiative</Button>}
      />
      {detail && feedback && <p
        id="initiative-refresh"
        role="status"
        className={failure ? "rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" : "text-sm text-ink-500"}
      >{feedback}</p>}
    </div>
  </>;
}
