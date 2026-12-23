"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { useQuery } from "@tanstack/react-query";
import {
  Mail,
  Search,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { Alert, Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { EmailSendBar, useEmailDelivery } from "@/components/email/EmailDelivery";
import { EmailDraftField } from "@/components/email/EmailDraftField";
import { SelectedRecipient } from "@/components/email/SelectedRecipient";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";
import { api } from "@/lib/api";
import { MAX_RECIPIENTS, recipientSelection } from "@/lib/email-recipients";
import { emailText } from "@/lib/email-text";
import type { EmailAudience, EmailRecipient } from "@/lib/types";
import { cn } from "@/lib/utils";

function canUseEmail(context: Awaited<ReturnType<typeof api.getAuthMe>> | undefined) {
  if (!context || context.auth_kind !== "session" || !context.is_active) return false;
  const role = context.role.toLowerCase();
  if (!["admin", "supervisor", "agent"].includes(role)) return false;
  return context.app_mode === "production" || role === "admin";
}

export default function EmailPage() {
  const authQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const emailAccess = canUseEmail(authQuery.data);
  const [audience, setAudience] = useState<EmailAudience>("agents");
  const [search, setSearch] = useState(() => emailText("search", ""));
  const [directorySearch, setDirectorySearch] = useState("");
  const searchDirectory = useDebouncedCallback((search: string) => setDirectorySearch(search.trim()), 300);
  const searchPending = directorySearch !== search.value;
  const [selected, setSelected] = useState<EmailRecipient[]>([]);
  const [subject, setSubject] = useState(() => emailText("subject", ""));
  const [body, setBody] = useState(() => emailText("body", ""));

  const statusQuery = useQuery({
    queryKey: ["email-status"],
    queryFn: api.getEmailStatus,
    enabled: emailAccess,
  });
  const recipientsQuery = useQuery({
    queryKey: ["email-recipients", audience, directorySearch],
    queryFn: ({ signal }) => api.getEmailRecipients(audience, directorySearch, signal),
    enabled: emailAccess && search.valid && !searchPending,
  });
  const delivery = useEmailDelivery(() => {
    setSelected([]);
    setSubject(emailText("subject", ""));
    setBody(emailText("body", ""));
  });

  const directory = !search.valid || searchPending || recipientsQuery.isError ? undefined : recipientsQuery.data;
  const directoryPaused = !searchPending && recipientsQuery.isPaused && !directory;
  const recipients = directory?.recipients ?? [];
  const selection = useMemo(() => recipientSelection(selected, directory?.recipients ?? []), [selected, directory]);
  const directoryStatus = !search.valid ? "Search paused"
    : directory ? `${directory.total}${directory.truncated ? "+" : ""} matching`
    : directoryPaused ? "Directory offline"
    : recipientsQuery.isError && !searchPending ? "Directory unavailable"
    : "Loading directory…";
  const configured = statusQuery.isSuccess && statusQuery.data.configured;
  const canSend = configured && selected.length > 0 && subject.valid && body.valid && !delivery.pending;
  const isAdmin = authQuery.data?.role.toLowerCase() === "admin";

  function changeSearch(raw: string) {
    const next = emailText("search", raw);
    setSearch(next);
    if (next.valid && next.value) {
      searchDirectory(raw);
    } else {
      searchDirectory.cancel();
      if (next.valid) setDirectorySearch("");
    }
  }

  const changeAudience = (nextAudience: EmailAudience) => {
    if (nextAudience === audience) return;
    setAudience(nextAudience);
    setSelected([]);
    changeSearch("");
    delivery.clearNotice();
  };

  const toggleRecipient = (recipient: EmailRecipient) => {
    delivery.clearNotice();
    setSelected((current) => {
      if (current.some((item) => item.id === recipient.id)) {
        return current.filter((item) => item.id !== recipient.id);
      }
      if (current.length >= MAX_RECIPIENTS) return current;
      return [...current, recipient];
    });
  };

  function addMatches() {
    if (!selection.additions.length) return;
    delivery.clearNotice();
    setSelected([...selected, ...selection.additions]);
  }

  function focusRecipient(recipient?: EmailRecipient) {
    const target = document.getElementById(recipient ? `remove-${recipient.id}` : "email-search");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: recipient ? "nearest" : "center" });
  }

  function renderRecipient(recipient: EmailRecipient) {
    return (
      <SelectedRecipient
        key={recipient.id}
        recipient={recipient}
        onRemove={() => {
          const index = selected.indexOf(recipient);
          focusRecipient(selected[index - 1] ?? selected[1]);
          toggleRecipient(recipient);
        }}
      />
    );
  }

  if (authQuery.isLoading) {
    return <PageFrame className="max-w-6xl"><Skeleton className="h-28 w-full" /><Skeleton className="h-96 w-full" /></PageFrame>;
  }

  if (authQuery.isError) {
    return <ErrorState title="Email access could not be checked" description="Your session could not be verified, so no recipient data was requested." actionLabel="Retry access check" onRetry={() => void authQuery.refetch()} retrying={authQuery.isFetching} />;
  }

  if (!emailAccess) {
    return (
      <EmptyState
        className="mx-auto min-h-80 max-w-2xl"
        icon={<ShieldCheck className="h-5 w-5" />}
        title={authQuery.data?.auth_kind === "demo_fallback" ? "Sign in to send email" : "Email access is unavailable"}
        description={authQuery.data?.app_mode === "demo" ? "Demo email delivery is limited to an authenticated administrator so public or non-admin demo sessions cannot create billable sends." : "An active agent, supervisor, or administrator session is required."}
        action={authQuery.data?.auth_kind === "demo_fallback" ? <Link href="/login?next=/email" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-semantic-primary px-4 text-sm font-semibold text-white">Sign in</Link> : undefined}
      />
    );
  }

  return (
    <PageFrame className="max-w-6xl">
      <PageHeader eyebrow="Team communication" icon={<Mail className="h-5 w-5" />} title="Email" description="Send private SendGrid deliveries to team agents or synced end users." />

      {!delivery.online ? (
        <Alert title="Email offline" density="compact">
          {delivery.pending ? "Waiting for the provider to confirm delivery." : "You can edit your draft. Sending requires a connection."}
        </Alert>
      ) : statusQuery.isLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : statusQuery.isError ? (
        <Alert variant="danger" title="Email status unavailable" action={<Button size="sm" variant="secondary" onClick={() => void statusQuery.refetch()}>Retry</Button>}>
          Tickety OPS Tower could not confirm whether SendGrid is configured.
        </Alert>
      ) : configured ? (
        <Alert variant="success" title="SendGrid is ready">
          Messages are sent from the verified {statusQuery.data?.from_name || "Tickety OPS Tower"} sender. Recipient addresses remain private from one another.
        </Alert>
      ) : (
        <Alert variant="warning" title="SendGrid setup required" action={isAdmin ? <Link href="/settings#settings-email" className="text-xs font-semibold text-semantic-primary hover:underline">Configure email</Link> : undefined}>
          An administrator must save a SendGrid API key and verified sender email before messages can be sent.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <fieldset disabled={delivery.pending} className="min-w-0 overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm" aria-labelledby="email-recipient-heading">
          <div className="border-b border-linen-400 p-4 sm:p-5">
            <h2 id="email-recipient-heading" className="text-sm font-semibold text-ink-700">Choose recipients</h2>
            <p className="mt-1 text-xs leading-5 text-ink-500">Select up to {MAX_RECIPIENTS} recipients from one audience per message.</p>
            <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Recipient audience">
              <AudienceButton active={audience === "agents"} icon={Users} label="Agents" description="Tickety OPS Tower and synced agents" onClick={() => changeAudience("agents")} />
              <AudienceButton active={audience === "users"} icon={UserRound} label="Users" description="Synced requesters" onClick={() => changeAudience("users")} />
            </div>
            <label className="relative mt-4 block">
              <span className="sr-only">Search {audience}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
              <input
                id="email-search"
                className="input-base input-search scroll-mt-16"
                type="search"
                value={search.raw}
                aria-invalid={search.error ? true : undefined}
                aria-describedby={search.error ? "email-search-error" : undefined}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder={`Search ${audience} by name, email, or title`}
              />
            </label>
            <p id="email-search-error" role="status" className="mt-1.5 text-xs font-medium text-rust-600 empty:mt-0">{search.error}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-linen-300 bg-linen-100 px-4 py-2 text-xs text-ink-500">
            <div role="status" className="leading-5 tabular-nums">
              <span className="block">{directoryStatus}</span>
              <strong className="font-semibold text-ink-700">{selected.length} of {MAX_RECIPIENTS} selected</strong>
            </div>
            <button
              type="button"
              onClick={addMatches}
              disabled={!recipients.length}
              aria-disabled={!selection.additions.length}
              aria-describedby={selection.hint ? "recipient-limit" : undefined}
              className="min-h-10 rounded-lg border border-linen-400 bg-white px-2.5 font-semibold text-semantic-primary hover:bg-clay-50 aria-disabled:cursor-default aria-disabled:bg-linen-100 aria-disabled:text-ink-500"
            >
              {selection.label}
            </button>
            {selection.hint && <p id="recipient-limit" className="mt-1 w-full leading-5 text-ink-600">{selection.hint}</p>}
          </div>

          {search.valid && <div className="max-h-[30rem] overflow-y-auto">
            {directory?.truncated && <p className="border-b border-linen-300 bg-amber-50 px-4 py-2 text-xs text-amber-800">Showing the first matches. Refine your search to find someone else.</p>}
            {searchPending || recipientsQuery.isLoading ? (
              <div className="space-y-2 p-4">{[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-14 w-full" />)}</div>
            ) : directoryPaused ? (
              <EmptyState className="m-4" density="compact" title="Waiting for a connection" description="Your search will resume when you reconnect." />
            ) : recipientsQuery.isError ? (
              <ErrorState className="m-4" title="Recipient directory unavailable" description="No addresses were loaded." onRetry={() => void recipientsQuery.refetch()} retrying={recipientsQuery.isFetching} />
            ) : recipients.length === 0 ? (
              <EmptyState className="m-4 min-h-48" icon={audience === "agents" ? <Users className="h-5 w-5" /> : <UserRound className="h-5 w-5" />} title={`No ${audience} found`} description={search.value ? "Try a different search." : audience === "users" ? "Refresh the external ITSM directory in Settings to load requesters." : "No active agents with deliverable email addresses are available."} />
            ) : (
              <div className="divide-y divide-linen-300">
                {recipients.map((recipient) => {
                  const checked = selection.selectedIds.has(recipient.id);
                  const disabled = !checked && selection.full;
                  return (
                    <label key={recipient.id} className={cn("flex items-start gap-3 px-4 py-3 transition-colors", disabled ? "cursor-default" : "cursor-pointer hover:bg-linen-100", checked && "bg-clay-50")}>
                      <input type="checkbox" className="mt-1 h-4 w-4 rounded border-linen-500 text-semantic-primary" checked={checked} disabled={disabled} onChange={() => toggleRecipient(recipient)} />
                      <span className="min-w-0 flex-1">
                        <span className="block whitespace-normal break-words text-sm font-semibold text-ink-700 [overflow-wrap:anywhere]">{recipient.name}</span>
                        <span className="mt-0.5 block whitespace-normal break-words text-xs text-ink-500 [overflow-wrap:anywhere]">{recipient.email}</span>
                        <span className="mt-1 block text-xs capitalize text-ink-500 [overflow-wrap:anywhere]">{recipient.title || "No title"} · {recipient.source}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>}
        </fieldset>

        <form
          className="rounded-2xl border border-linen-400 bg-linen-50 p-4 shadow-sm sm:p-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSend) return;
            delivery.send({
              audience,
              recipient_ids: selected.map((recipient) => recipient.id),
              subject: subject.value,
              body: body.value,
            });
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="email-message-heading" className="text-sm font-semibold text-ink-700">Compose message</h2>
              <p className="mt-1 text-xs leading-5 text-ink-500">Plain-text delivery with your Tickety OPS Tower identity added to the footer.</p>
            </div>
            <span className="rounded-full border border-linen-400 bg-linen-100 px-2.5 py-1 text-[11px] font-semibold capitalize text-ink-500">{audience}</span>
          </div>

          <fieldset disabled={delivery.pending} aria-labelledby="email-message-heading" className="mt-5 min-w-0 space-y-4">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-ink-700">To</span>
                {selected.length > 0 && <button type="button" className="min-h-8 text-xs font-semibold text-ink-500 hover:text-ink-700" onClick={() => { focusRecipient(); delivery.clearNotice(); setSelected([]); }}>Clear all</button>}
              </div>
              <div className="mt-2 min-h-14 rounded-lg border border-linen-400 bg-linen-100 p-2">
                {selected.length === 0 ? <span className="px-1 text-xs text-ink-400">Choose recipients from the directory.</span> : (
                  <div className="flex flex-wrap gap-1.5">
                    {selected.slice(0, 6).map(renderRecipient)}
                    {selected.length > 6 && <details className="w-full rounded-lg border border-linen-300 bg-white px-2 py-1.5">
                      <summary className="cursor-pointer text-xs font-semibold text-ink-500">{selected.length - 6} more recipient{selected.length - 6 === 1 ? "" : "s"}</summary>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selected.slice(6).map(renderRecipient)}
                      </div>
                    </details>}
                  </div>
                )}
              </div>
            </div>

            <EmailDraftField label="Subject" text={subject} onChange={(value) => { setSubject(emailText("subject", value)); delivery.clearNotice(); }} />
            <EmailDraftField label="Message" text={body} onChange={(value) => { setBody(emailText("body", value)); delivery.clearNotice(); }} />
          </fieldset>

          <EmailSendBar delivery={delivery} count={selected.length} enabled={canSend} review={subject.error ? "subject" : body.error ? "message" : undefined} />
        </form>
      </div>
    </PageFrame>
  );
}

function AudienceButton({ active, icon: Icon, label, description, onClick }: { active: boolean; icon: typeof Users; label: string; description: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn("flex min-h-16 items-center gap-3 rounded-xl border px-3 text-left transition-colors", active ? "border-clay-400 bg-clay-50 text-clay-700" : "border-linen-400 bg-linen-50 text-ink-600 hover:bg-linen-100")}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block text-[11px] text-ink-400">{description}</span></span>
    </button>
  );
}
