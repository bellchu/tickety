import type { ExternalUserSyncResponse } from "./types";

export type DirectoryNotice = {
  variant: "info" | "success" | "warning" | "danger";
  title: string;
  summary: string;
  details?: string[];
};

function directorySyncErrorMessage(detail: string): string {
  if (detail.endsWith(":account_suspended")) {
    return "The Freshservice account is suspended. Reactivate it in Freshservice before refreshing this directory.";
  }
  if (detail === "external_agent_fetch_failed:http_status_403") {
    return "Freshservice denied access to the agent directory. Verify the integration agent role and agent-read permission.";
  }
  if (detail === "external_requester_fetch_failed:http_status_403") {
    return "Freshservice denied access to the requester directory. Verify the integration agent role and requester-read permission.";
  }
  if (detail.endsWith(":http_status_401")) {
    return "Freshservice rejected the configured credential. Reconnect OAuth or replace the API key before refreshing.";
  }
  if (detail.startsWith("external_group_")) return "Check the provider’s group access and try again.";
  return "Check the provider connection and try again.";
}

function count(value: number, label: string) {
  return `${value.toLocaleString()} ${label}${value === 1 ? "" : "s"}`;
}

export function directoryNotice(response: ExternalUserSyncResponse): DirectoryNotice {
  if (response.status === "skipped") {
    return {
      variant: "info",
      title: "Directory refresh already in progress",
      summary: "No second refresh started. Check the directory again when the current refresh finishes.",
    };
  }
  const { result, status } = response;
  if (!result || !["completed", "completed_with_errors", "failed"].includes(status)) {
    return { variant: "danger", title: "Refresh status unknown", summary: "Check the directory before trying again." };
  }
  const failed = status === "failed";
  const partial = status === "completed_with_errors" || result.errors > 0 || result.group_errors > 0;
  const details = [...new Set(result.error_details.map(directorySyncErrorMessage))].slice(0, 3);
  const changes = [
    `${result.total.toLocaleString()} fetched`,
    `${result.created.toLocaleString()} new`,
    `${result.updated.toLocaleString()} updated`,
    `${result.unchanged.toLocaleString()} unchanged`,
    result.deactivated && `${result.deactivated.toLocaleString()} deactivated`,
    count(result.memberships, "membership"),
  ];
  const issues = [
    result.errors && count(result.errors, "identity error"),
    result.group_errors && count(result.group_errors, "group error"),
  ];
  return {
    variant: failed ? "danger" : partial ? "warning" : "success",
    title: failed ? "Directory refresh failed" : partial ? "Directory partially refreshed" : "Directory refreshed",
    summary: failed
      ? issues.filter(Boolean).join(" · ") || "Check the provider connection and try again."
      : [...changes, ...issues].filter(Boolean).join(" · "),
    details,
  };
}
