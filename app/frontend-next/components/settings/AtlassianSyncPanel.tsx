"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Badge, Button } from "@/components/ui";
import { api } from "@/lib/api";
import { formatLocalDateTime, resolvedLocalTimeZone } from "@/lib/date-time";
import type { AtlassianRun, ConfluenceCounts, JiraCounts } from "@/lib/types";

const states = {
  running: ["Running", "info"],
  success: ["Successful", "success"],
  failed: ["Failed", "danger"],
  partial: ["Partial", "warning"],
} as const;

function RunBadge({ run }: { run: AtlassianRun }) {
  const [label, variant] = states[run.status];
  return <Badge variant={variant} dot>{label}</Badge>;
}

function Counts({ counts }: { counts: ConfluenceCounts | JiraCounts }) {
  const values: [string, number][] = "new" in counts ? [
    ["Scanned", counts.scanned], ["New", counts.new], ["Updated", counts.updated],
    ["Unchanged", counts.unchanged], ["Invalid", counts.invalid], ["Errors", counts.errors],
    ["Attachments copied", counts.attachments], ["Attachment errors", counts.attachment_errors],
  ] : [
    ["Scanned", counts.scanned], ["New", counts.created - counts.updated],
    ["Updated", counts.updated], ["Unchanged", counts.unchanged],
    ["Archived", counts.archived], ["Restored", counts.restored], ["Skipped", counts.invalid],
  ];
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-500">
      {values.map(([name, count]) => (
        <div key={name} className="flex gap-1.5">
          <dt>{name}</dt><dd className="font-semibold tabular-nums text-ink-700">{count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

type Props = { provider: "Jira" | "Confluence"; ready: boolean; dirty: boolean };

export function AtlassianSyncPanel({ provider, ready, dirty }: Props) {
  const jira = provider === "Jira";
  const queryKey = [jira ? "jira-sync" : "confluence-sync"];
  const client = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: jira ? api.jiraStatus : api.confluenceStatus,
    refetchInterval: (current) => current.state.data?.history[0]?.status === "running" ? 5000 : 30000,
  });
  const sync = useMutation<JiraCounts | ConfluenceCounts, Error, number | undefined>({
    mutationFn: (retryOf?: number) => jira ? api.syncJira(retryOf) : api.importConfluence(retryOf),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey }),
      client.invalidateQueries({ queryKey: [jira ? "sync-status" : "kb-categories"] }),
      client.invalidateQueries({ queryKey: [jira ? "tickets" : "kb-articles"] }),
    ]),
  });
  const status = query.data;
  const latest = status?.history[0];
  const retry = latest?.status === "failed" || latest?.status === "partial";
  const busy = latest?.status === "running" || sync.isPending;
  const disabled = !ready || dirty || !status?.configured || query.isError || busy || Boolean(latest?.retry_after);
  const next = !status?.enabled ? "Paused" : status.next_run_at
    ? formatLocalDateTime(status.next_run_at) : "Awaiting worker";

  return (
    <section aria-label={`${provider} sync status`} className="space-y-4 border-t border-linen-400 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink-700">Sync status</h3>
            {latest && <RunBadge run={latest} />}
          </div>
          {status?.scope && <p className="mt-1 break-all text-xs text-ink-500">{status.scope} · {resolvedLocalTimeZone()}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" pending={query.isFetching} pendingLabel="Refreshing…" onClick={() => void query.refetch()}>Refresh</Button>
          <Button type="button" size="sm" disabled={disabled} pending={sync.isPending} pendingLabel="Syncing…" onClick={() => sync.mutate(retry ? latest.id : undefined)}>
            {retry ? "Retry sync" : "Sync now"}
          </Button>
        </div>
      </div>
      {dirty && <p className="text-xs text-ink-500">Save changes before syncing. History reflects the saved {jira ? "project" : "space"}.</p>}
      {query.isError && <Alert variant="warning" title="Could not refresh sync status">Refresh to check the latest run before syncing.</Alert>}
      {status && !status.configured && <p className="text-sm text-ink-500">Save a valid site, {jira ? "project key" : "space ID"}, email and token to start syncing.</p>}
      {status?.configured && (
        <>
          <dl className="grid gap-4 rounded-lg bg-linen-100 p-4 text-xs text-ink-500 sm:grid-cols-2">
            <div><dt>Last successful sync</dt><dd className="mt-1 text-sm font-semibold text-ink-700">{formatLocalDateTime(status.last_success_at, undefined, "Never")}</dd></div>
            <div><dt>Next scheduled run</dt><dd className="mt-1 text-sm font-semibold text-ink-700">{next}{status.overdue && " · Overdue"}</dd></div>
          </dl>
          {!latest && <p className="text-sm text-ink-500">No syncs recorded for this {jira ? "project" : "space"}.</p>}
          {latest?.counts && <Counts counts={latest.counts} />}
          {latest?.error && <Alert variant={retry && latest.status === "failed" ? "danger" : "warning"} title={latest.status === "failed" ? "Sync failed" : jira ? "Jira sync partially completed" : "Some pages were skipped"}>
            {latest.error}{latest.retry_after && ` Retry after ${formatLocalDateTime(latest.retry_after)}.`}
          </Alert>}
          {latest && (
            <details className="rounded-lg border border-linen-400 px-4">
              <summary className="cursor-pointer py-3 text-sm font-semibold text-ink-700">Sync history · {status.history.length} most recent</summary>
              <ol className="max-h-96 divide-y divide-linen-300 overflow-y-auto">
                {status.history.map((run) => (
                  <li key={run.id} className="space-y-2 py-3 text-xs text-ink-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <RunBadge run={run} />
                      <span className="font-semibold text-ink-700">#{run.id} · {run.retry_of ? `Retry of #${run.retry_of}` : run.trigger}{run.counts && "historical" in run.counts && run.counts.historical === 1 && " · Date range"}</span>
                      <span>{formatLocalDateTime(run.started_at)}{run.finished_at && ` – ${formatLocalDateTime(run.finished_at)}`}</span>
                    </div>
                    {run.counts && <Counts counts={run.counts} />}
                    {run.error && <p className="text-rust-600">{run.error}</p>}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
      {sync.isError && !latest?.error && <Alert variant="danger" title="Could not sync">{sync.error.message}</Alert>}
    </section>
  );
}
