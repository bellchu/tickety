"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Plus, RefreshCw, Search, ShieldCheck, Trash2, Unlink, UserCog, Users } from "lucide-react";
import { Alert, Badge, Button, ConfirmDialog, DataListCard, DataTable, DataTableViewport, Dialog, EmptyState, ErrorState, IconButton, ListText, Skeleton } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { canAccessAdministration, isDemoContext } from "@/lib/auth";
import { providerSelection } from "@/lib/agent-identity";
import { accountChanges, accountDraft, type AccountSave } from "@/lib/agent-account";
import type { UserExternalIdentityLink, UserOut } from "@/lib/types";
import { PageFrame, PageHeader } from "@/components/layout/PageLayout";

const ROLES = [
  { value: "admin", label: "Admin", icon: ShieldCheck, description: "Full platform and access control" },
  { value: "supervisor", label: "Supervisor", icon: UserCog, description: "Queue, team, and reporting oversight" },
  { value: "agent", label: "Agent", icon: Users, description: "Assigned work and ticket updates" },
];
const USER_PAGE_SIZE = 50;

function roleVariant(role: string): "danger" | "warning" | "success" | "neutral" {
  if (role === "admin") return "danger";
  if (role === "supervisor") return "warning";
  if (role === "agent") return "success";
  return "neutral";
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

export default function AgentsPage() {
  const queryClient = useQueryClient();
  const authQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const canManageUsers = canAccessAdministration(authQuery.data);
  const isDemoMode = isDemoContext(authQuery.data);
  const [account, setAccount] = useState<UserOut | "new" | null>(null);
  const [deactivating, setDeactivating] = useState<UserOut | null>(null);
  const [purging, setPurging] = useState<UserOut | null>(null);
  const [linking, setLinking] = useState<UserOut | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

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
    enabled: canManageUsers,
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
    enabled: canManageUsers,
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => api.deleteUser(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      setDeactivating(null);
      setNotice("Agent access deactivated.");
    },
  });
  const reactivateMutation = useMutation({
    mutationFn: (id: string) => api.updateUser(id, { is_active: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      setNotice("Agent access reactivated.");
    },
  });
  const purgeMutation = useMutation({
    mutationFn: (id: string) => api.purgeUser(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      setPurging(null);
      setNotice("Deactivated account permanently purged.");
    },
  });
  const setIdentityMutation = useMutation({
    mutationFn: ({ userId, externalUserId }: { userId: string; externalUserId: string }) => api.setAgentIdentityLink(userId, externalUserId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agent-identity-links"] });
      setLinking(null);
      setNotice("Provider work identity linked. Personal and team inboxes will use provider-authoritative assignment.");
    },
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
    enabled: canManageUsers && visibleUserIds.length > 0,
  });
  const linksByUser = useMemo(() => {
    const result = new Map<string, UserExternalIdentityLink[]>();
    for (const link of identityLinksQuery.data || []) {
      result.set(link.user_id, [...(result.get(link.user_id) || []), link]);
    }
    return result;
  }, [identityLinksQuery.data]);

  const filteredUsers = activeUsers;
  const filteredInactiveUsers = inactiveUsers;
  const activeRoleCounts = usersQuery.data?.pages[0]?.activeRoleCounts;
  const retrying = usersQuery.isFetching && !usersQuery.isLoading;
  const hasIdentitySnapshot = identityLinksQuery.data !== undefined;
  const identityLinksLoading = identityLinksQuery.isLoading && !hasIdentitySnapshot;
  const identityLinksUnavailable = identityLinksQuery.isError && !hasIdentitySnapshot;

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
    <PageFrame>
      <PageHeader eyebrow="Team operations" icon={<Users className="h-4 w-4" />} title="Agents" description="Manage operational roles, access, and team capacity from one controlled roster." actions={<Button leadingIcon={<Plus className="h-4 w-4" />} onClick={() => setAccount("new")}>Add agent</Button>} />

      {notice && <Alert variant="success" title="Saved" action={<Button size="sm" variant="ghost" onClick={() => setNotice(null)}>Dismiss</Button>}>{notice}</Alert>}

      {usersQuery.isLoading ? (
        <section aria-label="Loading role coverage" aria-busy="true" className="grid gap-3 sm:grid-cols-3">
          {ROLES.map(({ value }) => <Skeleton key={value} className="h-36 w-full" rounded="lg" />)}
        </section>
      ) : !usersQuery.isError ? (
        <section aria-label="Role coverage" className="grid gap-3 sm:grid-cols-3">
          {ROLES.map(({ value, label, icon: Icon, description }) => (
            <div key={value} className="rounded-2xl border border-linen-400 bg-linen-50 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-linen-200 text-ink-500"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                <span className="text-2xl font-semibold tabular-nums text-ink-700">{activeRoleCounts?.[value as "admin" | "supervisor" | "agent"] ?? 0}</span>
              </div>
              <p className="mt-4 text-sm font-semibold text-ink-700">{label}</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">{description}</p>
            </div>
          ))}
        </section>
      ) : null}

      {identityLinksQuery.isError && (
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
        <div className="flex flex-col gap-3 border-b border-linen-400 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink-700">Active roster</h2>
            <p className="mt-1 text-xs text-ink-500">{usersQuery.isLoading ? "Loading roster…" : usersQuery.isError ? "Roster unavailable" : `${activeUsers.length} active loaded${usersQuery.hasNextPage ? "; more available" : ""}`}</p>
          </div>
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search agents</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
            <input className="input-base input-search w-full" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, role, or title" />
          </label>
        </div>

        {usersQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading agents" aria-busy="true">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
        ) : usersQuery.isError ? (
          <ErrorState className="m-5" title="The roster could not be loaded" description="No access changes were made. Check the service connection and try again." onRetry={() => void usersQuery.refetch()} retrying={retrying} />
        ) : filteredUsers.length === 0 ? (
          <EmptyState className="m-5" icon={<Users className="h-5 w-5" />} title={search ? "No agents match this search" : "No active agents"} description={search ? "Try a name, role, email address, or title." : "Add an agent to begin assigning operational work."} action={search ? <Button variant="secondary" onClick={() => setSearch("")}>Clear search</Button> : <Button onClick={() => setAccount("new")}>Add agent</Button>} />
        ) : (
          <>
            <div className="grid gap-3 bg-linen-100/60 p-3 md:hidden">
              {filteredUsers.map((user) => <AgentCard key={user.id} user={user} links={linksByUser.get(user.id) || []} identityState={identityLinksUnavailable ? "unavailable" : identityLinksLoading ? "loading" : "ready"} onLink={() => { setIdentityMutation.reset(); setLinking(user); }} onEdit={() => setAccount(user)} onDeactivate={() => { deactivateMutation.reset(); setDeactivating(user); }} />)}
            </div>
            <DataTableViewport label="Active agent roster" className="hidden md:block">
              <DataTable className="min-w-[840px]">
                <colgroup><col className="w-[28%]" /><col className="w-[14%]" /><col className="w-[17%]" /><col className="w-[23%]" /><col className="w-[8%]" /><col className="w-[10%]" /></colgroup>
                <thead className="bg-linen-100 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-400">
                  <tr><th className="px-5 py-3" scope="col">Agent</th><th className="px-4 py-3" scope="col">Access</th><th className="px-4 py-3" scope="col">Title</th><th className="px-4 py-3" scope="col">Work identity</th><th className="px-4 py-3 text-right" scope="col">Impact</th><th className="px-5 py-3 text-right" scope="col"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody className="divide-y divide-linen-300">
                  {filteredUsers.map((user) => (
                    <tr key={user.id} className="transition-colors hover:bg-linen-100">
                      <td className="px-5 py-4"><AgentIdentity user={user} /></td>
                      <td className="px-4 py-4"><Badge variant={roleVariant(user.role)} dot>{user.role}</Badge><span className="mt-2 block text-[11px] font-medium text-ink-400">Tier {user.tier}</span></td>
                      <td className="px-4 py-4"><ListText text={user.title || "Not set"} lines={2} className="text-xs text-ink-500" /></td>
                      <td className="px-4 py-4"><WorkIdentity links={linksByUser.get(user.id) || []} state={identityLinksUnavailable ? "unavailable" : identityLinksLoading ? "loading" : "ready"} /></td>
                      <td className="px-4 py-4 text-right font-medium tabular-nums text-ink-700">{user.impact_points.toLocaleString()}</td>
                      <td className="px-5 py-4"><div className="flex justify-end gap-1"><IconButton size="sm" disabled={!hasIdentitySnapshot} aria-label={`Link work identity for ${user.name}`} icon={<Link2 className="h-4 w-4" />} onClick={() => { setIdentityMutation.reset(); setLinking(user); }} /><IconButton size="sm" aria-label={`Edit ${user.name}`} icon={<UserCog className="h-4 w-4" />} onClick={() => setAccount(user)} /><IconButton size="sm" aria-label={`Deactivate ${user.name}`} icon={<Trash2 className="h-4 w-4" />} onClick={() => { deactivateMutation.reset(); setDeactivating(user); }} /></div></td>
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
          <h2 className="text-sm font-semibold text-ink-700">Deactivated accounts</h2>
          <p className="mt-1 text-xs text-ink-500">{inactiveUsersQuery.isLoading ? "Loading deactivated accounts…" : inactiveUsersQuery.isError ? "Deactivated accounts unavailable" : `${inactiveUsers.length} deactivated loaded${inactiveUsersQuery.hasNextPage ? "; more available" : ""}. Reactivate an account to restore access; purging permanently removes its authentication data.`}</p>
        </div>
        {inactiveUsersQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading deactivated accounts" aria-busy="true"><Skeleton className="h-14 w-full" /></div>
        ) : inactiveUsersQuery.isError ? (
          <ErrorState className="m-5" title="Deactivated accounts could not be loaded" description="Active account management remains available. Try this directory again before reactivating or purging an account." onRetry={() => void inactiveUsersQuery.refetch()} retrying={inactiveUsersQuery.isFetching} />
        ) : filteredInactiveUsers.length === 0 ? (
          <EmptyState className="m-5" icon={<Users className="h-5 w-5" />} title={search ? "No deactivated accounts match this search" : "No deactivated accounts"} description={search ? "Try another name, role, email address, or title." : "Accounts will appear here after their access is deactivated."} />
        ) : (
          <div className="divide-y divide-linen-300">
            {reactivateMutation.isError && <Alert className="m-4" variant="danger" title="Reactivation failed">{reactivateMutation.error instanceof Error ? reactivateMutation.error.message : "Please try again."}</Alert>}
            {filteredInactiveUsers.map((user) => (
              <div key={user.id} className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 opacity-75"><AgentIdentity user={user} /></div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <Badge variant="neutral">Deactivated</Badge>
                  <Badge variant={roleVariant(user.role)}>{user.role}</Badge>
                  <Button size="sm" variant="secondary" disabled={reactivateMutation.isPending} pending={reactivateMutation.isPending && reactivateMutation.variables === user.id} pendingLabel="Reactivating…" leadingIcon={<RefreshCw className="h-4 w-4" />} onClick={() => { reactivateMutation.reset(); reactivateMutation.mutate(user.id); }}>Reactivate</Button>
                  <Button size="sm" variant="destructive" disabled={reactivateMutation.isPending} leadingIcon={<Trash2 className="h-4 w-4" />} onClick={() => { purgeMutation.reset(); setPurging(user); }}>Purge</Button>
                </div>
              </div>
            ))}
            {inactiveUsersQuery.hasNextPage && <div className="flex justify-center p-4"><Button variant="secondary" pending={inactiveUsersQuery.isFetchingNextPage} pendingLabel="Loading…" onClick={() => void inactiveUsersQuery.fetchNextPage()}>Load more deactivated accounts</Button></div>}
          </div>
        )}
      </section>

      {account && (
        <UserFormDialog
          key={account === "new" ? "create" : `edit-${account.id}`}
          user={account === "new" ? null : account}
          demoMode={isDemoMode}
          onClose={() => setAccount(null)}
          onSaved={(message) => {
            setAccount(null);
            setNotice(message);
          }}
        />
      )}
      {linking && (
        <WorkIdentityDialog
          key={linking.id}
          user={linking}
          existingLinks={linksByUser.get(linking.id) || []}
          allLinks={identityLinksQuery.data || []}
          onOpenChange={(open) => {
            if (open) return;
            setLinking(null);
            setIdentityMutation.reset();
          }}
          onSubmit={(externalUserId) => setIdentityMutation.mutate({ userId: linking.id, externalUserId })}
          pending={setIdentityMutation.isPending}
          error={setIdentityMutation.error}
        />
      )}
      <ConfirmDialog open={Boolean(deactivating)} onOpenChange={(open) => { if (!open) { setDeactivating(null); deactivateMutation.reset(); } }} title="Deactivate agent access?" description={<><span>{deactivating?.name ?? "This agent"} will no longer appear in the active roster or receive new assignments. Historical work remains available, and an administrator can reactivate the account later.</span>{deactivateMutation.isError && <span role="alert" className="mt-3 block font-semibold text-semantic-danger">{deactivateMutation.error instanceof Error ? deactivateMutation.error.message : "Deactivation failed. Please try again."}</span>}</>} confirmLabel="Deactivate agent" destructive pending={deactivateMutation.isPending} onConfirm={() => { if (deactivating) deactivateMutation.mutate(deactivating.id); }} />
      <ConfirmDialog open={Boolean(purging)} onOpenChange={(open) => { if (!open) { setPurging(null); purgeMutation.reset(); } }} title="Permanently purge this account?" description={<><span>{purging?.name ?? "This user"} and all sign-in data, SSO links, recognitions, approvals, and time entries owned by the account will be permanently removed. Historical records with optional attribution will remain but will no longer identify this user. This cannot be undone.</span>{purgeMutation.isError && <span role="alert" className="mt-3 block font-semibold text-semantic-danger">{purgeMutation.error instanceof Error ? purgeMutation.error.message : "Account purge failed. Please try again."}</span>}</>} confirmLabel="Permanently purge" destructive pending={purgeMutation.isPending} onConfirm={() => { if (purging) purgeMutation.mutate(purging.id); }} />
    </PageFrame>
  );
}

function AgentIdentity({ user }: { user: UserOut }) {
  return <div className="flex min-w-0 items-center gap-3"><span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-700 text-xs font-semibold text-white">{initials(user.name) || "?"}</span><span className="min-w-0"><ListText text={user.name} lines={1} className="font-semibold text-ink-700" /><ListText text={user.email || "No email"} lines={1} className="text-xs text-ink-400" /></span></div>;
}

function WorkIdentity({ links, state = "ready" }: { links: UserExternalIdentityLink[]; state?: "loading" | "unavailable" | "ready" }) {
  if (state === "loading") return <span className="text-xs text-ink-400">Checking…</span>;
  if (state === "unavailable") return <span className="text-xs font-medium text-semantic-warning">Unavailable</span>;
  if (!links.length) return <span className="text-xs text-ink-400">Not linked</span>;
  return <div className="space-y-1">{links.map((link) => <div key={link.id} className="min-w-0"><ListText text={link.external_name} lines={1} className="text-xs font-semibold text-ink-600" /><ListText text={`${link.provider} · ${link.external_email || link.external_id}`} lines={1} className="text-[10px] text-ink-400" /></div>)}</div>;
}

function AgentCard({ user, links, identityState, onLink, onEdit, onDeactivate }: { user: UserOut; links: UserExternalIdentityLink[]; identityState: "loading" | "unavailable" | "ready"; onLink: () => void; onEdit: () => void; onDeactivate: () => void }) {
  return <DataListCard><div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0 flex-1"><AgentIdentity user={user} /></div><div className="flex shrink-0 gap-1"><IconButton size="sm" disabled={identityState !== "ready"} aria-label={`Link work identity for ${user.name}`} icon={<Link2 className="h-4 w-4" />} onClick={onLink} /><IconButton size="sm" aria-label={`Edit ${user.name}`} icon={<UserCog className="h-4 w-4" />} onClick={onEdit} /><IconButton size="sm" aria-label={`Deactivate ${user.name}`} icon={<Trash2 className="h-4 w-4" />} onClick={onDeactivate} /></div></div><div className="mt-4 flex flex-wrap items-center gap-2 border-t border-linen-300 pt-3"><Badge variant={roleVariant(user.role)} dot>{user.role}</Badge><Badge>T{user.tier}</Badge><span className="text-xs whitespace-nowrap text-ink-500">{user.impact_points.toLocaleString()} impact</span><ListText text={user.title || "Title not set"} lines={2} className="w-full text-xs text-ink-500 xs:w-auto xs:max-w-[15rem]" /></div><div className="mt-3 border-t border-linen-300 pt-3"><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-400">Work identity</p><WorkIdentity links={links} state={identityState} /></div></DataListCard>;
}

function WorkIdentityDialog({
  user, existingLinks, allLinks, onOpenChange, onSubmit, pending, error,
}: {
  user: UserOut;
  existingLinks: UserExternalIdentityLink[];
  allLinks: UserExternalIdentityLink[];
  onOpenChange: (open: boolean) => void;
  onSubmit: (externalUserId: string) => void;
  pending: boolean;
  error: unknown;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [unlinking, setUnlinking] = useState<UserExternalIdentityLink | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement>(null);
  const [directorySearchInput, setDirectorySearchInput] = useState("");
  const [directorySearch, setDirectorySearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDirectorySearch(directorySearchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [directorySearchInput]);
  const tooLong = Array.from(directorySearchInput.trim()).length > 200;
  const searchPending = directorySearchInput.trim() !== directorySearch;
  const externalQuery = useQuery({
    queryKey: ["external-users", "agent-identity-picker", directorySearch],
    queryFn: () => api.getExternalUsers({ userType: "agent", search: directorySearch, limit: 200 }),
    enabled: !tooLong && !searchPending,
  });
  const queryClient = useQueryClient();
  const unlink = useMutation({
    mutationFn: (link: UserExternalIdentityLink) => api.deleteAgentIdentityLink(link),
    onSuccess: async (_, removed) => {
      const filter = { queryKey: ["agent-identity-links"] };
      queryClient.setQueriesData<UserExternalIdentityLink[]>(filter, links =>
        links?.filter(link => link.id !== removed.id || link.external_user_id !== removed.external_user_id)
      );
      await queryClient.invalidateQueries(filter);
      returnFocusRef.current = searchRef.current;
      setUnlinking(null);
    },
    onError: async (failure) => {
      if (failure instanceof APIError && [404, 409].includes(failure.status)) {
        await queryClient.invalidateQueries({ queryKey: ["agent-identity-links"] });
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
  const ready = !tooLong && !loading && externalQuery.isSuccess;
  const { choices, selected, replacing } = providerSelection(
    ready ? externalQuery.data.users : [], allLinks, user.id, selectedId,
  );
  const errorMessage = error instanceof Error ? error.message : error ? String(error) : null;
  const picker = (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title="Link provider work identity"
      description={`Choose the provider identity for ${user.name}. This determines which tickets appear in their inbox.`}
      dismissible={!pending}
      closeOnBackdrop={!pending}
      footer={(
        <>
          <Button variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            disabled={!selected || pending}
            pending={pending}
            pendingLabel="Linking…"
            onClick={() => selected && onSubmit(selected.id)}
          >
            {replacing ? "Replace identity" : "Link identity"}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        {errorMessage && <Alert variant="danger" title="Identity was not changed">{errorMessage}</Alert>}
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
                    disabled={pending || syncMutation.isPending}
                    aria-label={`Unlink ${link.external_name} (${link.provider} #${link.external_id}) from ${user.name}`}
                    leadingIcon={<Unlink className="h-4 w-4" />}
                    onClick={(event) => {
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
        <Field label="Search provider agents">
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              className="input-base input-search min-h-10"
              value={directorySearchInput}
              aria-invalid={tooLong}
              aria-describedby={tooLong ? "provider-search-error" : undefined}
              disabled={pending}
              onChange={(event) => {
                setDirectorySearchInput(event.target.value);
                setSelectedId("");
              }}
              placeholder="Name, email or provider ID"
            />
          </span>
        </Field>
        {tooLong && <p id="provider-search-error" role="alert" className="text-xs text-semantic-danger">Use 200 characters or fewer to search.</p>}
        <Field label="Provider agent" required>
          <select
            className="input-base min-h-10"
            value={selected?.id ?? ""}
            onChange={(event) => setSelectedId(event.target.value)}
            disabled={!choices.length || pending}
          >
            <option value="">{loading && !tooLong ? "Loading provider agents…" : "Select an agent identity"}</option>
            {choices.map(external => (
              <option key={external.id} value={external.id}>{external.name} · {external.email || external.external_id}</option>
            ))}
          </select>
        </Field>
        {selected && (
          <div role="status" className="rounded-lg border border-linen-300 bg-linen-100 p-3 text-sm text-ink-600 [overflow-wrap:anywhere]">
            <p className="font-semibold text-ink-700">{selected.name} · {selected.provider} #{selected.external_id}</p>
            {selected.email && <p>{selected.email}</p>}
            {replacing && <p className="mt-2 font-medium">This will replace {replacing.external_name} for {user.name}.</p>}
          </div>
        )}
        {!tooLong && !loading && externalQuery.isError && (
          <Alert variant="warning" title="Provider agents unavailable" action={<Button size="sm" variant="secondary" onClick={() => void externalQuery.refetch()}>Retry search</Button>}>
            The provider directory could not be loaded.
          </Alert>
        )}
        {ready && !choices.length && (
          <Alert variant="info" title={directorySearch ? "No active unlinked agents match this search" : "No active unlinked provider agents"}>
            {directorySearch ? "Try another name, email address, or provider ID." : "Refresh the directory to retrieve current provider agents and group memberships."}
          </Alert>
        )}
        {ready && externalQuery.data?.has_more && <p className="text-xs leading-5 text-ink-400">More agents match than can be shown at once. Refine the search to find the intended identity.</p>}
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          leadingIcon={<RefreshCw className="h-3.5 w-3.5" />}
          pending={syncMutation.isPending}
          pendingLabel="Refreshing…"
          onClick={() => {
            setSelectedId("");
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
