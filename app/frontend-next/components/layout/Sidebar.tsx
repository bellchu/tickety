"use client";

import { useSyncExternalStore, type RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { canAccessAdministration, canAccessProtectedIntelligence, canManageOperationalRecords, isDemoContext } from "@/lib/auth";
import { TicketyLogo } from "@/components/layout/TicketyLogo";
import { LoginLink } from "@/components/layout/LoginLink";
import { LogoutButton } from "@/components/layout/LogoutButton";
import { ProductIcon } from "@/components/icons/ProductIcon";
import {
  isNavigationItemActive,
  navigationSections,
  type NavigationIconKey,
  type NavigationVisibility,
} from "@/lib/navigation";
import {
  LayoutDashboard,
  Tickets,
  Users,
  BookOpen,
  ChartColumn,
  Trophy,
  Settings as SettingsIcon,
  Radar,
  Layers,
  CircleAlert,
  GitBranch,
  Laptop,
  MessageSquareText,
  Clock3,
  ChevronRight,
  Activity,
  Mail,
  Headset,
  Route,
  ClipboardList,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navigationIcons: Record<NavigationIconKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  agent: Headset,
  tickets: Tickets,
  time: Clock3,
  services: Layers,
  problems: CircleAlert,
  changes: GitBranch,
  assets: Laptop,
  knowledge: BookOpen,
  agents: Users,
  email: Mail,
  surveys: MessageSquareText,
  leaderboard: Trophy,
  reports: ChartColumn,
  intelligence: Radar,
  routing: Route,
  requirements: ClipboardList,
};

function initials(name?: string) {
  if (!name) return "ME";
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const desktopQuery = "(min-width: 64rem)";

function subscribeToDesktop(onChange: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function Sidebar({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  const pathname = usePathname();
  const desktop = useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );

  if (desktop) {
    return (
      <aside
        id="app-navigation"
        aria-label="Application navigation"
        className="fixed inset-y-0 left-0 z-50 w-[var(--app-sidebar-width)]"
      >
        <SidebarContent />
      </aside>
    );
  }

  return (
    <dialog
      key={pathname}
      ref={ref}
      id="app-navigation"
      aria-label="Application navigation"
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[calc(100%-2.75rem)] border-0 bg-transparent p-0 shadow-2xl backdrop:bg-[#010D1B]/70 backdrop:backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <SidebarContent onClose={() => ref.current?.close()} />
    </dialog>
  );
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { data: me } = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const canAccessAdmin = canAccessAdministration(me);
  const canAccessIntelligence = canAccessProtectedIntelligence(me);
  const canAccessOperations = canManageOperationalRecords(me);
  const isDemoWorkspace = isDemoContext(me);
  const isDemoFallback = me?.auth_kind === "demo_fallback";
  const showLogin = isDemoFallback;
  const showLogout = me?.auth_kind === "session";
  const canSeeItem = (visibility: NavigationVisibility) => (
    visibility === "all"
    || (visibility === "admin" && canAccessAdmin)
    || (visibility === "operations" && canAccessOperations)
    || (visibility === "intelligence" && canAccessIntelligence)
  );

  return (
    <div className="flex h-full flex-col border-r border-white/10 bg-[#010D1B] text-white">
      <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-white/10 bg-[#010D1B] px-4">
        {onClose && (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            className="order-last inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <Link href="/" className="-ml-0.5 rounded-md focus:outline-none focus:ring-2 focus:ring-clay-300" onClick={onClose}>
          <TicketyLogo inverse size="md" />
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <nav aria-label="Workspace" className="relative z-10 grow space-y-4 px-3 py-4 lg:min-h-48 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-gutter:stable]">
          {navigationSections.map((group) => {
            const visibleItems = group.items.filter((item) => canSeeItem(item.visibility));
            if (!visibleItems.length) return null;
            const groupId = `nav-${group.label.toLowerCase().replaceAll(" ", "-")}`;
            const groupActive = visibleItems.some((item) => isNavigationItemActive(pathname, item.href));
            return (
              <div key={group.label} role="group" aria-labelledby={groupId}>
                <div
                  id={groupId}
                  className={cn(
                    "px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors",
                    groupActive ? "text-sky-300" : "text-slate-400"
                  )}
                >
                  {group.label}
                </div>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = navigationIcons[item.icon];
                    const active = isNavigationItemActive(pathname, item.href);
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={onClose}
                        className={cn(
                          "group flex min-h-11 items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2563EB] lg:min-h-9",
                          active
                            ? "bg-sky-400/15 font-semibold text-white ring-1 ring-inset ring-sky-300/15"
                            : "font-normal text-slate-300 hover:bg-white/[0.055] hover:text-white"
                        )}
                      >
                        <ProductIcon icon={Icon} active={active} />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="relative z-10 space-y-1 border-t border-white/10 bg-[#021123] p-3">
          {showLogin && (
            <LoginLink
              onNavigate={onClose}
              className="mb-1 w-full border-white/15 bg-white/[0.06] text-white hover:border-white/25 hover:bg-white/10 focus-visible:ring-[#2563EB] focus-visible:ring-offset-[#010D1B]"
            />
          )}

          {(canAccessAdmin || canAccessIntelligence || isDemoWorkspace) && (
            <div role="group" aria-labelledby="nav-admin">
              <div id="nav-admin" className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Admin</div>
              <div className="space-y-1">
                {canAccessAdmin && (
                  <Link
                    href="/settings/status"
                    onClick={onClose}
                    aria-current={pathname.startsWith("/settings/status") ? "page" : undefined}
                    className={cn(
                      "group flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2563EB]",
                      pathname.startsWith("/settings/status")
                        ? "bg-sky-400/15 font-semibold text-white ring-1 ring-inset ring-sky-300/15"
                        : "font-normal text-slate-300 hover:bg-white/[0.055] hover:text-white"
                    )}
                  >
                    <ProductIcon icon={Activity} active={pathname.startsWith("/settings/status")} />
                    Status
                  </Link>
                )}
                <Link
                  href="/settings"
                  onClick={onClose}
                  aria-current={pathname === "/settings" ? "page" : undefined}
                  className={cn(
                    "group flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2563EB]",
                    pathname === "/settings"
                      ? "bg-sky-400/15 font-semibold text-white ring-1 ring-inset ring-sky-300/15"
                      : "font-normal text-slate-300 hover:bg-white/[0.055] hover:text-white"
                  )}
                >
                  <ProductIcon icon={SettingsIcon} active={pathname === "/settings"} />
                  {canAccessIntelligence && !canAccessAdmin ? "AI settings" : "Settings"}{!canAccessAdmin && !canAccessIntelligence && <span className="sr-only"> (sign in as a demo administrator to manage settings)</span>}
                </Link>
              </div>
            </div>
          )}

          <div className="mt-2 border-t border-white/10 pt-3">
            <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Account
            </div>
            <Link
              href="/profile"
              onClick={onClose}
              aria-current={pathname.startsWith("/profile") ? "page" : undefined}
              className={cn(
                "group flex min-h-14 items-center gap-3 rounded-md px-2.5 py-2 text-[13px] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2563EB]",
                pathname.startsWith("/profile")
                  ? "bg-white/[0.09] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]"
                  : "text-[#9AA5B3] hover:bg-white/[0.05] hover:text-white"
              )}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.08] text-[11px] font-semibold text-white">
                {initials(isDemoFallback ? "Demo workspace" : me?.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block whitespace-normal break-words font-medium text-[#F2F5F8] [overflow-wrap:anywhere]">
                  {isDemoFallback ? "Demo workspace" : me?.name || "My profile"}
                </span>
                <span className="mt-0.5 block whitespace-normal break-words text-[11px] text-slate-400 [overflow-wrap:anywhere]">
                  {isDemoFallback ? "View demo profile" : me?.email || "View my profile"}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-400" aria-hidden="true" />
              <span className="sr-only">My profile</span>
            </Link>

            {showLogout && (
              <LogoutButton
                onNavigate={onClose}
                variant="ghost"
                size="sm"
                errorClassName="text-red-300"
                className="mt-1 w-full justify-start border-transparent px-2.5 text-slate-400 hover:bg-white/[0.035] hover:text-white focus-visible:ring-[#2563EB] focus-visible:ring-offset-[#010D1B]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
