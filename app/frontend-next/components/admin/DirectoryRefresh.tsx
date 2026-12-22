"use client";

import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui";
import { api } from "@/lib/api";
import { directoryNotice, type DirectoryNotice } from "@/lib/directory-refresh";

const mutationKey = ["refresh-provider-directory"];
const directoryQueries = [
  ["external-users"],
  ["agent-identity-links"],
  ["agent-workspace"],
  ["routing", "directory-people"],
  ["routing", "directory-person"],
];

export function useDirectoryRefresh() {
  const client = useQueryClient();
  const pending = useIsMutating({ mutationKey }) > 0;
  const mutation = useMutation({
    mutationKey,
    mutationFn: api.syncExternalUsers,
    onSuccess: () => Promise.all(directoryQueries.map(queryKey => client.invalidateQueries({ queryKey }))),
  });

  function refresh() {
    if (!client.isMutating({ mutationKey })) mutation.mutate();
  }

  const notice: DirectoryNotice | null = pending
    ? { variant: "info", title: "Refreshing directory…", summary: "Checking identities and group memberships." }
    : mutation.isError
      ? { variant: "danger", title: "Directory refresh failed", summary: mutation.error.message || "Check the provider connection and try again." }
      : mutation.isSuccess ? directoryNotice(mutation.data) : null;

  return { refresh, pending, notice };
}

export function DirectoryRefreshNotice({ notice }: { notice: DirectoryNotice | null }) {
  if (!notice) return null;
  return (
    <Alert
      variant={notice.variant}
      title={notice.title}
      aria-atomic="true"
      className="flex-row gap-2 px-3 py-2 text-xs leading-5 text-ink-700"
    >
      <p>{notice.summary}</p>
      {notice.details?.map(message => <p key={message} className="mt-1">{message}</p>)}
    </Alert>
  );
}
