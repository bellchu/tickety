"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, Plus, RefreshCw, ShieldCheck, Trash2, Unlink, UserCog, Users } from "lucide-react";
import { Alert, Badge, Button, ConfirmDialog, DataListCard, DataTable, DataTableViewport, Dialog, EmptyState, ErrorState, ListText, Skeleton } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { canAccessAdministration, isDemoContext } from "@/lib/auth";
import { agentSearch, rosterCount } from "@/lib/agent-search";
import { providerAvailability, providerSelection } from "@/lib/agent-identity";
import { accountChanges, accountDraft, type AccountSave } from "@/lib/agent-account";
import type { UserExternalIdentityLink, UserOut } from "@/lib/types";
import { AgentLinkDialog, type AgentLinkChange } from "@/components/admin/AgentLinkDialog";
import { AgentAccessDialog, type AgentAccessChange } from "@/components/admin/AgentAccessDialog";
import { SearchField } from "@/components/ui/SearchField";
import { AgentActions } from "@/components/admin/AgentActions";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";

const ROLES = [
  { value: "admin", label: "Admin", icon: ShieldCheck, description: "Full platform and access control" },
  { value: "supervisor", label: "Supervisor", icon: UserCog, description: "Queue, team, and reporting oversight" },
  { value: "agent", label: "Agent", icon: Users, description: "Assigned work and ticket updates" },
] as const;
const USER_PAGE_SIZE = 50;

function roleVariant(role: string): "danger" | "warning" | "success" | "neutral" {
  if (role === "admin") return "danger";
  if (role === "supervisor") return "warning";
  if (role === "agent") return "success";
  return "neutral";
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).map((part) => Array.from(part)[0]).slice(0, 2).join("").toUpperCase();
}

function useAgentSearch() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const { term, error: searchError, pending: searchPending } = agentSearch(search, debouncedSearch);

  useEffect(() => {
    if (!searchPending) return;
    const timer = window.setTimeout(() => setDebouncedSearch(term), 300);
    return () => window.clearTimeout(timer);
  }, [searchPending, term]);

  function onSearch(value: string) {
    setSearch(value);
    if (!value.trim()) setDebouncedSearch("");
  }

  return { search, onSearch, debouncedSearch, term, searchError, searchPending };
}

export default function AgentsPage() {
  const authQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const canManageUsers = canAccessAdministration(authQuery.data);
  const isDemoMode = isDemoContext(authQuery.data);
  const [account, setAccount] = useState<UserOut | "new" | null>(null);
  const [accessChange, setAccessChange] = useState<AgentAccessChange | null>(null);
  const activeHeading = useRef<HTMLHeadingElement>(null);
  const inactiveHeading = useRef<HTMLHeadingElement>(null);
  const [linking, setLinking] = useState<UserOut | null>(null);
  const [notice, setNotice] = useState<{ message: string; section?: "active" | "inactive" } | null>(null);
  const { search, onSearch, debouncedSearch, term, searchError, searchPending } = useAgentSearch();
  const canSearch = canManageUsers && !searchError && !searchPending;

  const usersQuery = useInfiniteQuery({
    queryKey: ["users", "active", debouncedSearch],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.getUsersPage({
      search: debouncedSearch || undefined,
      isActive: true,
      limit: USER_PAGE_SIZE,
      offset: pageParam,
      includeSummary: pageParam === 0,
    }),
    getNextPageParam: (lastPage) => lastPage.hasMore
      ? lastPage.offset + lastPage.limit
      : undefined,
    enabled: canSearch,
  });
  const inactiveUsersQuery = useInfiniteQuery({
    queryKey: ["users", "inactive", debouncedSearch],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.getUsersPage({
      search: debouncedSearch || undefined,
      isActive: false,
      limit: USER_PAGE_SIZE,
      offset: pageParam,
    }),
    getNextPageParam: (lastPage) => lastPage.hasMore
      ? lastPage.offset + lastPage.limit
      : undefined,
    enabled: canSearch,
  });

  const activeUsers = useMemo(
    () => usersQuery.data?.pages.flatMap((page) => page.users) ?? [],
    [usersQuery.data],
  );
  const inactiveUsers = useMemo(
    () => inactiveUsersQuery.data?.pages.flatMap((page) => page.users) ?? [],
    [inactiveUsersQuery.data],
  );
  const visibleUserIds = useMemo(
    () => activeUsers.map((user) => user.id),
    [activeUsers],
  );
  const identityLinksQuery = useQuery({
    queryKey: ["agent-identity-links", visibleUserIds],
    queryFn: () => api.getAgentIdentityLinks(visibleUserIds),
    enabled: canSearch && visibleUserIds.length > 0,
  });
  const linksByUser = useMemo(() => {
    const result = new Map<string, UserExternalIdentityLink[]>();
    for (const link of identityLinksQuery.data || []) {
      result.set(link.user_id, [...(result.get(link.user_id) || []), link]);
    }
    return result;
  }, [identityLinksQuery.data]);

  const activeRoleCounts = usersQuery.data?.pages[0]?.activeRoleCounts;
  const loadingActive = searchPending || usersQuery.isLoading;
  const loadingInactive = searchPending || inactiveUsersQuery.isLoading;
  const retrying = usersQuery.isFetching && !usersQuery.isLoading;
  const hasIdentitySnapshot = identityLinksQuery.data !== undefined;
  const identityLinksLoading = identityLinksQuery.isLoading && !hasIdentitySnapshot;
  const identityLinksUnavailable = identityLinksQuery.isError && !hasIdentitySnapshot;

  const identityState = identityLinksUnavailable ? "unavailable" : identityLinksLoading ? "loading" : "ready";
  const actionsFor = (user: UserOut) => (
    <AgentActions
      user={user}
      disabled={!hasIdentitySnapshot}
      onLink={() => setLinking(user)}
      onEdit={() => setAccount(user)}
      onDeactivate={() => setAccessChange({ action: "deactivate", user })}
    />
  );

  const feedback = notice && (
    <Alert variant="success" title="Saved" action={<Button size="sm" variant="ghost" onClick={() => setNotice(null)}>Dismiss</Button>}>
      {notice.message}
    </Alert>
  );

  if (authQuery.isLoading) {
    return <div className="mx-auto max-w-7xl space-y-6" aria-busy="true" aria-label="Checking user management access"><Skeleton className="h-28 w-full" /><Skeleton className="h-80 w-full" /></div>;
  }

  if (authQuery.isError) {
    return <ErrorState title="User management access could not be checked" description="Your session could not be verified, so no user account data was requested." actionLabel="Retry access check" onRetry={() => void authQuery.refetch()} retrying={authQuery.isFetching} />;
  }

  if (!canManageUsers) {
    return <EmptyState className="mx-auto min-h-72 max-w-2xl" icon={<ShieldCheck className="h-5 w-5" />} title={isDemoMode ? "Demo administrator access required" : "Administrator access required"} description={isDemoMode ? "Sign in with an active demo administrator account to manage users, roles, and access." : "Only active administrators can manage users, roles, and access."} />;
  }

  return (
    <PageFrame className="space-y-4 sm:space-y-4 sm:[@media(min-height:32rem)]:space-y-6">
      <PageHeader
        className="pb-4"
        eyebrow="Team operations"
        icon={<Users className="h-4 w-4" />}
        title="Agents"
        description="Manage account access, roles and work identities."
        actions={<Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => setAccount("new")}>Add agent</Button>}
      />

      {!notice?.section && feedback}

      <section aria-label="All active agents by role" aria-busy={usersQuery.isLoading} className="grid grid-cols-3 gap-1.5 sm:[@media(min-height:32rem)]:gap-3">
        {ROLES.map(({ value, label, icon: Icon, description }) => (
          <div key={value} className="min-w-0 rounded-xl border border-linen-400 bg-linen-50 px-1 py-2 text-center shadow-sm sm:[@media(min-height:32rem)]:rounded-2xl sm:[@media(min-height:32rem)]:p-4 sm:[@media(min-height:32rem)]:text-left">
            <div className="flex items-center justify-center gap-2 sm:[@media(min-height:32rem)]:justify-between">
              <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-linen-200 text-ink-500 sm:[@media(min-height:32rem)]:grid"><Icon className="h-4 w-4" aria-hidden="true" /></span>
              <span className="text-xl font-semibold tabular-nums text-ink-700 [overflow-wrap:anywhere] sm:[@media(min-height:32rem)]:text-2xl">
                {usersQuery.isError ? "—" : activeRoleCounts?.[value] ?? "…"}
              </span>
            </div>
            <p className="mt-0.5 text-xs font-semibold text-ink-700 [overflow-wrap:anywhere] sm:[@media(min-height:32rem)]:mt-3 sm:[@media(min-height:32rem)]:text-sm">{label}</p>
            <p className="mt-1 hidden text-xs leading-5 text-ink-500 sm:[@media(min-height:32rem)]:block">{description}</p>
          </div>
        ))}
      </section>

      <div role="search" aria-label="Agent accounts" className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
        <SearchField
          label="Search agents"
          clearLabel="Clear agent search"
          placeholder="Name, email, role or title"
          value={search}
          error={searchError}
          onChange={onSearch}
        />
        {!searchError && (
          <div aria-live="polite" aria-atomic="true" className="flex flex-wrap gap-2 text-xs font-medium text-ink-600 sm:w-72">
            <RosterLink href="#active-roster" label="Active" count={rosterCount(activeUsers.length, usersQuery, searchPending)} />
            <RosterLink href="#deactivated-accounts" label="Deactivated" count={rosterCount(inactiveUsers.length, inactiveUsersQuery, searchPending)} />
          </div>
        )}
      </div>

      {!searchError && (
        <>
          {!loadingActive && identityLinksQuery.isError && (
            <Alert
              variant="warning"
              title={hasIdentitySnapshot ? "Work identity refresh failed" : "Work identities are unavailable"}
              action={<Button size="sm" variant="secondary" onClick={() => void identityLinksQuery.refetch()} pending={identityLinksQuery.isFetching} pendingLabel="Retrying…">Retry</Button>}
            >
              {hasIdentitySnapshot
                ? "The last verified mappings remain visible. Linking is available from that snapshot, and the service will still reject conflicts."
                : "The roster remains available, but linking is disabled until existing provider mappings can be verified."}
            </Alert>
          )}

          <section className="overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm">
            <div className="border-b border-linen-400 p-4">
              <h2 id="active-roster" ref={activeHeading} tabIndex={-1} className="scroll-mt-24 text-sm font-semibold text-ink-700">Active roster</h2>
            </div>

            {notice?.section === "active" && <div className="p-4">{feedback}</div>}
            {loadingActive ? (
              <div className="space-y-3 p-5" aria-label="Loading agents" aria-busy="true">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
            ) : usersQuery.isError ? (
              <ErrorState className="m-5" title="The roster could not be loaded" description="Check the connection and retry to see current agent access." onRetry={() => void usersQuery.refetch()} retrying={retrying} />
            ) : activeUsers.length === 0 ? (
              <EmptyState
                className="m-4"
                density="compact"
                title={term ? "No active agents match this search" : "No active agents"}
                description={term ? "Try another name, email, role or title." : "Add an agent to begin assigning operational work."}
                action={!term && <Button onClick={() => setAccount("new")}>Add agent</Button>}
              />
            ) : (
              <>
                <div className="grid gap-3 bg-linen-100/60 p-3 sm:grid-cols-2 xl:hidden">
                  {activeUsers.map(user => (
                    <DataListCard key={user.id} aria-label={user.name} className="flex flex-col gap-3">
                      <AgentIdentity user={user} showTitle />
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={roleVariant(user.role)} dot>{user.role}</Badge>
                        <Badge>Tier {user.tier}</Badge>
                        <span className="ml-auto text-xs font-medium tabular-nums text-ink-600">{user.impact_points.toLocaleString()} impact</span>
                      </div>
                      <div className="flex-1 border-t border-linen-300 pt-3">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-500">Work identity</p>
                        <WorkIdentity links={linksByUser.get(user.id) || []} state={identityState} />
                      </div>
                      {actionsFor(user)}
                    </DataListCard>
                  ))}
                </div>
                <DataTableViewport label="Active agent roster" className="hidden xl:block">
                  <DataTable>
                    <colgroup>
                      <col className="w-[27%]" />
                      <col className="w-32" />
                      <col />
                      <col className="w-32" />
                      <col className="w-60" />
                    </colgroup>
                    <thead className="bg-linen-100 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                      <tr>
                        <th className="px-5 py-3" scope="col">Agent</th>
                        <th className="px-3 py-3" scope="col">Access</th>
                        <th className="px-3 py-3" scope="col">Work identity</th>
                        <th className="px-3 py-3 text-right" scope="col">Impact</th>
                        <th className="px-4 py-3 text-right" scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-linen-300">
                      {activeUsers.map(user => (
                        <tr key={user.id} className="transition-colors hover:bg-linen-100">
                          <td className="px-5 py-4"><AgentIdentity user={user} showTitle /></td>
                          <td className="px-3 py-4">
                            <Badge variant={roleVariant(user.role)} dot>{user.role}</Badge>
                            <span className="mt-1 block text-xs text-ink-500">Tier {user.tier}</span>
                          </td>
                          <td className="px-3 py-4"><WorkIdentity links={linksByUser.get(user.id) || []} state={identityState} /></td>
                          <td className="px-3 py-4 text-right font-medium tabular-nums text-ink-700">{user.impact_points.toLocaleString()}</td>
                          <td className="px-4 py-4">{actionsFor(user)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </DataTableViewport>
                {usersQuery.hasNextPage && <div className="flex justify-center border-t border-linen-300 p-4"><Button variant="secondary" pending={usersQuery.isFetchingNextPage} pendingLabel="Loading…" onClick={() => void usersQuery.fetchNextPage()}>Load more active agents</Button></div>}
              </>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-linen-400 bg-linen-50 shadow-sm" aria-label="Deactivated accounts">
            <div className="border-b border-linen-400 p-4">
              <h2 id="deactivated-accounts" ref={inactiveHeading} tabIndex={-1} className="scroll-mt-24 text-sm font-semibold text-ink-700">Deactivated accounts</h2>
              <p className="mt-1 text-xs text-ink-500">Reactivate to restore access. Purge permanently deletes the account and its data.</p>
            </div>
            {notice?.section === "inactive" && <div className="p-4">{feedback}</div>}
            {loadingInactive ? (
              <div className="space-y-3 p-5" aria-label="Loading deactivated accounts" aria-busy="true"><Skeleton className="h-14 w-full" /></div>
            ) : inactiveUsersQuery.isError ? (
              <ErrorState className="m-5" title="Deactivated accounts could not be loaded" description="Check the connection and retry to see deactivated accounts." onRetry={() => void inactiveUsersQuery.refetch()} retrying={inactiveUsersQuery.isFetching} />
            ) : inactiveUsers.length === 0 ? (
              <EmptyState className="m-5" icon={<Users className="h-5 w-5" />} density="compact" title={term ? "No deactivated accounts match this search" : "No deactivated accounts"} description={term ? "Try another name, role, email address, or title." : "Accounts will appear here after their access is deactivated."} />
            ) : (
              <div className="divide-y divide-linen-300">
                {inactiveUsers.map((user) => (
                  <div key={user.id} className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <AgentIdentity user={user} />
                      <div className="mt-2 flex flex-wrap gap-2 pl-12">
                        <Badge variant="neutral">Deactivated</Badge>
                        <Badge variant={roleVariant(user.role)}>{user.role}</Badge>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-auto sm:min-h-11 lg:min-h-9"
                        aria-label={`Reactivate ${user.name} (${user.email || user.id})`}
                        aria-haspopup="dialog"
                        leadingIcon={<RefreshCw className="h-4 w-4" />}
                        onClick={() => setAccessChange({ action: "reactivate", user })}
                      >
                        Reactivate
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="flex-auto text-rust-600 hover:bg-rust-400/10 hover:text-rust-600 sm:min-h-11 lg:min-h-9"
                        aria-label={`Purge ${user.name} (${user.email || user.id})`}
                        aria-haspopup="dialog"
                        leadingIcon={<Trash2 className="h-4 w-4" />}
                        onClick={() => setAccessChange({ action: "purge", user })}
                      >
                        Purge
                      </Button>
                    </div>
                  </div>
                ))}
                {inactiveUsersQuery.hasNextPage && <div className="flex justify-center p-4"><Button variant="secondary" pending={inactiveUsersQuery.isFetchingNextPage} pendingLabel="Loading…" onClick={() => void inactiveUsersQuery.fetchNextPage()}>Load more deactivated accounts</Button></div>}
              </div>
            )}
          </section>
        </>
      )}

      {account && (
        <UserFormDialog
          key={account === "new" ? "create" : `edit-${account.id}`}
          user={account === "new" ? null : account}
          demoMode={isDemoMode}
          onClose={() => setAccount(null)}
          onSaved={(message) => {
            setAccount(null);
            setNotice({ message });
          }}
        />
      )}
      {linking && (
        <WorkIdentityDialog
          key={linking.id}
          user={linking}
          existingLinks={linksByUser.get(linking.id) || []}
          allLinks={identityLinksQuery.data || []}
          rosterRef={activeHeading}
          onClose={() => setLinking(null)}
          onSaved={(message) => {
            setLinking(null);
            setNotice({ message, section: "active" });
          }}
        />
      )}
      {accessChange && (
        <AgentAccessDialog
          change={accessChange}
          rosterRef={accessChange.action === "deactivate" ? activeHeading : inactiveHeading}
          onCancel={() => setAccessChange(null)}
          onSaved={(message) => {
            setAccessChange(null);
            setNotice({ message, section: accessChange.action === "deactivate" ? "active" : "inactive" });
          }}
        />
      )}
    </PageFrame>
  );
}

function RosterLink({ href, label, count }: { href: string; label: string; count: string | null }) {
  return (
    <a href={href} className="inline-flex min-h-10 flex-auto flex-wrap items-center justify-center gap-1.5 rounded-lg border border-linen-400 bg-linen-50 px-2 hover:bg-linen-200">
      {label}
      <span className="font-semibold tabular-nums">
        {count === null ? <><span aria-hidden="true">…</span><span className="sr-only">Loading</span></> : count}
      </span>
      <ArrowDown className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
    </a>
  );
}

function AgentIdentity({ user, showTitle }: { user: UserOut; showTitle?: boolean }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-700 text-xs font-semibold text-white">
        {initials(user.name) || "?"}
      </span>
      <span className="min-w-0">
        <ListText text={user.name} className="text-sm font-semibold text-ink-700" />
        <ListText text={user.email || "No email"} className="text-xs text-ink-500" />
        {showTitle && <ListText text={user.title || "Title not set"} className="mt-1 text-xs text-ink-500" />}
      </span>
    </div>
  );
}

function WorkIdentity({ links, state }: { links: UserExternalIdentityLink[]; state: "loading" | "unavailable" | "ready" }) {
  if (state === "loading") return <span className="text-xs text-ink-500">Checking…</span>;
  if (state === "unavailable") return <span className="text-xs font-medium text-semantic-warning">Unavailable</span>;
  if (!links.length) return <span className="text-xs text-ink-500">Not linked</span>;
  return (
    <div className="space-y-2">
      {links.map(link => (
        <div key={link.id} className="min-w-0 text-xs text-ink-500">
          <ListText text={link.external_name} className="font-semibold text-ink-700" />
          <ListText text={`${link.provider} #${link.external_id}`} />
          {link.external_email && <ListText text={link.external_email} />}
        </div>
      ))}
    </div>
  );
}

function WorkIdentityDialog({
  user, existingLinks, allLinks, rosterRef, onClose, onSaved,
}: {
  user: UserOut;
  existingLinks: UserExternalIdentityLink[];
  allLinks: UserExternalIdentityLink[];
  rosterRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [review, setReview] = useState<AgentLinkChange | null>(null);
  const [conflict, setConflict] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [unlinking, setUnlinking] = useState<UserExternalIdentityLink | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement>(null);
  const { search, onSearch, debouncedSearch, searchPending, searchError } = useAgentSearch();
  const externalQuery = useQuery({
    queryKey: ["external-users", "agent-identity-picker", debouncedSearch],
    queryFn: () => api.getExternalUsers({ userType: "agent", unlinkedOnly: true, search: debouncedSearch, limit: 200 }),
    enabled: !searchError && !searchPending,
  });
  const queryClient = useQueryClient();
  const unlink = useMutation({
    mutationFn: (link: UserExternalIdentityLink) => api.deleteAgentIdentityLink(link),
    onSuccess: async (_, removed) => {
      const filter = { queryKey: ["agent-identity-links"] };
      queryClient.setQueriesData<UserExternalIdentityLink[]>(filter, links =>
        links?.filter(link => link.id !== removed.id || link.external_user_id !== removed.external_user_id)
      );
      await Promise.all([
        queryClient.invalidateQueries(filter),
        queryClient.invalidateQueries({ queryKey: ["external-users", "agent-identity-picker"] }),
        queryClient.invalidateQueries({ queryKey: ["agent-workspace"] }),
      ]);
      returnFocusRef.current = searchRef.current;
      setUnlinking(null);
    },
    onError: async (failure) => {
      if (failure instanceof APIError && [404, 409].includes(failure.status)) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["agent-identity-links"] }),
          queryClient.invalidateQueries({ queryKey: ["external-users", "agent-identity-picker"] }),
        ]);
        returnFocusRef.current = searchRef.current;
        setUnlinking(null);
      }
    },
  });
  const syncMutation = useMutation({
    mutationFn: api.syncExternalUsers,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["external-users"] }),
  });
  const loading = searchPending || externalQuery.isFetching || syncMutation.isPending;
  const ready = !searchError && !loading && externalQuery.isSuccess;
  const { choices, selected, replacing } = providerSelection(
    ready ? externalQuery.data.users : [], allLinks, user.id, selectedId,
  );
  const picker = (
    <Dialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      initialFocusRef={searchRef}
      title="Link provider work identity"
      description={`${user.name} (${user.email || user.id})`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!selected}
            aria-haspopup="dialog"
            onClick={(event) => {
              if (!selected) return;
              returnFocusRef.current = event.currentTarget;
              setReview({ selected, replacing });
            }}
          >
            {replacing ? "Review replacement" : "Review link"}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        {conflict && <Alert variant="danger" title="Link not saved">{conflict}</Alert>}
        {unlink.isSuccess && <Alert variant="success">Unlinked {unlink.variables.external_name} from {user.name}.</Alert>}
        {!unlinking && unlink.isError && <Alert variant="danger" title="Could not unlink identity">{unlink.error.message}</Alert>}
        {existingLinks.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-ink-600">Current mappings</p>
            <div className="mt-2 space-y-2">
              {existingLinks.map(link => (
                <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-linen-300 bg-linen-100 px-3 py-2">
                  <div className="min-w-0 flex-[1_1_9rem] text-xs text-ink-500 [overflow-wrap:anywhere]">
                    <p className="font-semibold text-ink-700">{link.external_name}</p>
                    <p>{link.provider} #{link.external_id}</p>
                    {link.external_email && <p>{link.external_email}</p>}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={syncMutation.isPending}
                    aria-label={`Unlink ${link.external_name} (${link.provider} #${link.external_id}) from ${user.name}`}
                    leadingIcon={<Unlink className="h-4 w-4" />}
                    onClick={(event) => {
                      setConflict("");
                      unlink.reset();
                      returnFocusRef.current = event.currentTarget;
                      setUnlinking(link);
                    }}
                  >
                    Unlink
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}
        <SearchField
          label="Search provider agents"
          showLabel
          inputRef={searchRef}
          clearLabel="Clear provider search"
          placeholder="Name, email, title or ID"
          value={search}
          error={searchError}
          onChange={(value) => {
            setConflict("");
            setSelectedId("");
            onSearch(value);
          }}
        />
        {!searchError && (loading || ready) && (
          <div className="min-h-17">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              {choices.length > 0 && (
                <label htmlFor="provider-agent" className="text-sm font-medium text-ink-700">
                  Provider agent <span className="text-semantic-danger">*</span>
                </label>
              )}
              <p role="status" aria-atomic="true" className="text-xs leading-5 text-ink-600">
                {ready
                  ? providerAvailability(choices.length, externalQuery.data.total, externalQuery.data.has_more, debouncedSearch)
                  : "Finding available agents…"}
              </p>
            </div>
            {choices.length > 0 && (
              <select
                id="provider-agent"
                className="input-base mt-2 min-h-10"
                required
                value={selected?.id ?? ""}
                onChange={(event) => {
                  setConflict("");
                  setSelectedId(event.target.value);
                }}
              >
                <option value="">Select an agent identity</option>
                {choices.map(external => (
                  <option key={external.id} value={external.id}>
                    {external.name} · {external.provider} #{external.external_id} · {external.binding_id}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {selected && (
          <div role="status" className="rounded-lg border border-linen-300 bg-linen-100 p-3 text-sm text-ink-600 [overflow-wrap:anywhere]">
            <p className="font-semibold text-ink-700">{selected.name} · {selected.provider} #{selected.external_id}</p>
            {selected.email && <p>{selected.email}</p>}
            <p className="text-xs">Integration {selected.binding_id}</p>
            {replacing && <p className="mt-2 font-medium">Replaces {replacing.external_name} ({replacing.provider} #{replacing.external_id}).</p>}
          </div>
        )}
        {!searchError && !loading && externalQuery.isError && (
          <Alert
            variant="warning"
            title="Provider agents unavailable"
            action={(
              <Button size="sm" variant="secondary" onClick={() => {
                searchRef.current?.focus();
                void externalQuery.refetch();
              }}>
                Retry search
              </Button>
            )}
          >
            The provider directory could not be loaded.
          </Alert>
        )}
        <Button
          size="sm"
          variant="secondary"
          leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
          pending={syncMutation.isPending}
          pendingLabel="Refreshing…"
          onClick={() => {
            setSelectedId("");
            setConflict("");
            searchRef.current?.focus();
            syncMutation.mutate();
          }}
        >
          Refresh provider directory
        </Button>
        {syncMutation.isError && <p role="alert" className="text-xs text-semantic-danger">{syncMutation.error instanceof Error ? syncMutation.error.message : "Directory refresh failed."}</p>}
      </div>
    </Dialog>
  );
  return (
    <>
      {picker}
      {review && (
        <AgentLinkDialog
          change={review}
          user={user}
          returnFocusRef={returnFocusRef}
          onCancel={() => setReview(null)}
          onConflict={(message) => {
            returnFocusRef.current = searchRef.current;
            setSelectedId("");
            setConflict(message);
            setReview(null);
          }}
          onSaved={(message) => {
            returnFocusRef.current = rosterRef.current;
            onSaved(message);
          }}
        />
      )}
      {unlinking && (
        <ConfirmDialog
          open
          title="Unlink work identity?"
          description={(
            <>
              <span className="block font-semibold text-ink-700">{unlinking.external_name} · {unlinking.provider} #{unlinking.external_id}</span>
              {unlinking.external_email && <span className="block">{unlinking.external_email}</span>}
              <span className="mt-3 block">{user.name} ({user.email || user.id}) will no longer see personal or team tickets through this identity. Their account and the tickets will stay intact.</span>
            </>
          )}
          destructive
          confirmLabel="Unlink identity"
          pendingLabel="Unlinking…"
          failureMessage={unlink.error?.message}
          returnFocusRef={returnFocusRef}
          onOpenChange={(open) => {
            if (open) return;
            unlink.reset();
            setUnlinking(null);
          }}
          onConfirm={async () => { await unlink.mutateAsync(unlinking); }}
        />
      )}
    </>
  );
}

function UserFormDialog({ user, demoMode, onClose, onSaved }: {
  user: UserOut | null;
  demoMode: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState(() => accountDraft(user));
  const [pending, setPending] = useState(false);
  const { errors, save } = accountChanges(user, draft, demoMode);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: (request: AccountSave) => request.kind === "edit"
      ? api.updateUser(request.id, request.payload)
      : api.createUser(request.payload),
    onError: () => setPending(false),
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard"] }),
      ]);
      onSaved(user ? `Updated the profile for ${saved.name}.` : `Created agent access for ${saved.name}.`);
    },
  });
  const formId = "agent-user-form";
  const control = (field: keyof typeof draft) => ({
    value: draft[field],
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": errors[field] ? `agent-${field}-error` : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      if (mutation.isError) mutation.reset();
      setDraft({ ...draft, [field]: event.target.value });
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open && !pending) onClose(); }}
      title={user ? `Edit ${user.name}` : "Add agent"}
      description={user ? user.email || user.id : "Create an operational account. Required fields are marked."}
      dismissible={!pending}
      closeOnBackdrop={!pending}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" form={formId} pending={pending} pendingLabel={user ? "Saving…" : "Creating…"} disabled={!save}>
            {user ? "Save changes" : "Create agent"}
          </Button>
        </>
      )}
    >
      <form id={formId} aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (!save || pending) return;
        setPending(true);
        mutation.mutate(save);
      }}>
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          <Field label="Name" required>
            <input className="input-base" autoComplete="off" required {...control("name")} />
            {errors.name && <FieldError field="name" message={errors.name} />}
          </Field>
          <Field label="Email" required>
            <input className="input-base" type="email" autoComplete="off" required {...control("email")} />
            {errors.email && <FieldError field="email" message={errors.email} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title">
              <input className="input-base" placeholder="Support engineer" {...control("title")} />
              {errors.title && <FieldError field="title" message={errors.title} />}
            </Field>
            <Field label="Role" required>
              <select className="input-base" required {...control("role")}>
                {ROLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </Field>
          </div>
          {user && demoMode ? (
            <p className="rounded-lg border border-linen-400 bg-linen-100 p-3 text-xs leading-5 text-ink-500">
              Password changes are unavailable in demo mode.
            </p>
          ) : (
            <Field label={user ? "New password" : "Password"} hint={user ? "Leave blank to keep the current password." : "Leave blank to generate a password."}>
              <input className="input-base" type="password" autoComplete="new-password" {...control("password")} />
              {errors.password && <FieldError field="password" message={errors.password} />}
            </Field>
          )}
          {mutation.isError && <Alert variant="danger" title="Changes were not saved">{mutation.error.message}</Alert>}
        </fieldset>
      </form>
    </Dialog>
  );
}

function FieldError({ field, message }: { field: string; message: string }) {
  return <span role="alert" id={`agent-${field}-error`} className="mt-1 block text-xs text-semantic-danger">{message}</span>;
}

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return <label className="block"><span className="text-sm font-medium text-ink-700">{label}{required && <span className="text-semantic-danger"> *</span>}</span>{hint && <span className="mt-0.5 block text-xs text-ink-400">{hint}</span>}<span className="mt-2 block">{children}</span></label>;
}
