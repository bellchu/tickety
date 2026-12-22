"use client";

import { useId } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import type { NotificationConfig } from "@/lib/types";
import { cn } from "@/lib/utils";

const queryKey = ["notif-config"];

function channelLabel(channel: string) {
  switch (channel) {
    case "in_app": return "In-app";
    case "email": return "Email";
    case "webhook": return "Webhook";
    default: return channel;
  }
}

export function NotificationSettings() {
  const query = useQuery({ queryKey, queryFn: api.getNotificationConfig, retry: false });
  if (query.isError) {
    const denied = query.error instanceof APIError && [401, 403].includes(query.error.status);
    return (
      <ErrorState
        density="compact"
        title={denied ? "Notification access could not be verified" : "Notifications could not be loaded"}
        description={denied ? "Check your administrator access and try again." : "Check your connection and try again."}
        onRetry={() => void query.refetch()}
        actionLabel="Retry notifications"
        retrying={query.isFetching}
      />
    );
  }
  if (query.isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">Loading notifications</span>
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}
      </div>
    );
  }
  if (!query.data.length) {
    return <EmptyState role="status" density="compact" title="No notification events configured" />;
  }
  return (
    <ul className="space-y-2">
      {query.data.map(item => <NotificationRow key={item.event} item={item} />)}
    </ul>
  );
}

export function NotificationRow({ item }: { item: NotificationConfig }) {
  const descriptionId = useId();
  const client = useQueryClient();
  const mutationKey = [...queryKey, item.event];
  const latest = useMutationState({
    filters: { mutationKey, exact: true },
    select: mutation => mutation.state,
  }).at(-1);
  const update = useMutation({
    mutationKey,
    mutationFn: (enabled: boolean) => api.updateNotificationConfig(item.event, enabled),
    onSuccess: async saved => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<NotificationConfig[]>(queryKey, rows =>
        rows?.map(row => row.event === saved.event ? saved : row)
      );
    },
    onError: error => {
      if (error instanceof APIError && [401, 403, 404].includes(error.status)) {
        return client.resetQueries({ queryKey });
      }
    },
  });
  const pending = latest?.status === "pending";
  const failed = latest?.status === "error" && latest.variables !== item.enabled;
  const saved = update.isSuccess && update.data.enabled === item.enabled;
  const channels = item.channels.split(",").map(value => value.trim()).filter(Boolean).map(channelLabel);
  const state = item.enabled ? "On" : "Off";

  return (
    <li className="rounded-xl border border-linen-400 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold text-ink-700">{item.label}</p>
          <div id={descriptionId} className="text-xs leading-5 text-ink-500">
            <p>{channels.join(" · ") || "No channels configured"}</p>
            <p className="font-mono text-[11px]">{item.event}</p>
          </div>
        </div>
        <div className="w-16 shrink-0 text-center">
          <button
            type="button"
            role="switch"
            aria-checked={item.enabled}
            aria-label={`${item.label} notifications`}
            aria-describedby={descriptionId}
            aria-disabled={pending || undefined}
            aria-busy={pending || undefined}
            onClick={() => {
              if (!client.isMutating({ mutationKey })) update.mutate(!item.enabled);
            }}
            className="inline-flex h-11 w-full scroll-mt-(--settings-offset) items-center justify-center rounded-lg align-middle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] aria-disabled:cursor-wait"
          >
            <span className={cn(
              "flex h-6 w-11 items-center rounded-full transition-colors",
              item.enabled ? "justify-end bg-moss-600" : "justify-start bg-ink-500",
            )} aria-hidden="true">
              <span className="mx-0.5 h-5 w-5 rounded-full bg-white shadow-sm" />
            </span>
          </button>
          <p role="status" aria-atomic="true" className="mt-1.5 text-xs font-medium text-ink-600">
            <span className="sr-only">{item.label} notifications </span>
            {pending ? "Saving…" : saved ? `Saved · ${state}` : state}
          </p>
        </div>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs font-medium leading-5 text-rust-600">
          <span className="sr-only">{item.label} notifications. </span>
          Couldn’t save. Use the switch to try again.
        </p>
      )}
    </li>
  );
}
