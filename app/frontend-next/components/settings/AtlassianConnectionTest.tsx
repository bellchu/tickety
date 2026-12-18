"use client";

import { useMutation } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { Alert, Button } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import type { Settings } from "@/lib/types";

type Product = "Jira" | "Confluence";

export function useAtlassianTest(product: Product, form: Partial<Settings>) {
  const jira = product === "Jira";
  const token = (jira ? form.JIRA_API_TOKEN : form.CONFLUENCE_API_TOKEN)?.trim();
  return useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: () => api.testAtlassianConnection(jira ? "jira" : "confluence", {
      site: (jira ? form.JIRA_BASE_URL : form.CONFLUENCE_BASE_URL)?.trim() || "",
      email: (jira ? form.JIRA_EMAIL : form.CONFLUENCE_EMAIL)?.trim() || "",
      target: (jira ? form.JIRA_PROJECT_KEY : form.CONFLUENCE_SPACE_ID)?.trim() || "",
      token: token && token !== "****" ? token : undefined,
    }),
  });
}

function failureMessage(error: Error) {
  if (!(error instanceof APIError)) return "Could not reach Tickety. Check your connection and try again.";
  if (error.status === 401 || error.status === 403) return "Sign in as an administrator to test this connection.";
  if (error.status === 429 && error.message.startsWith("ai_")) return "Tickety’s request limit was reached. Try again later.";
  return error.message;
}

export function AtlassianConnectionTest({ product, check }: {
  product: Product;
  check: ReturnType<typeof useAtlassianTest>;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" aria-label={`Test Connection for ${product}`}
          leadingIcon={<Plug className="h-4 w-4" />} pending={check.isPending} pendingLabel="Testing…"
          onClick={() => check.mutate()}>
          Test Connection
        </Button>
        <span className="text-xs text-ink-500">Checks these settings without saving or syncing.</span>
      </div>
      {check.isError && <Alert variant="danger" title={`${product} connection test failed`}>{failureMessage(check.error)}</Alert>}
      {check.data && <Alert variant="success" title={`${product} connection verified`}>
        Credentials accepted. {product === "Jira" ? "Issues can be listed in project" : "Pages can be listed in space"} {check.data.target} on {check.data.site}.
      </Alert>}
    </div>
  );
}
