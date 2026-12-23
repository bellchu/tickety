"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppExperience } from "@/components/layout/AppExperience";
import { Footer } from "@/components/layout/Footer";
import { LoginLink } from "@/components/layout/LoginLink";
import { Sidebar, SidebarTrigger } from "@/components/layout/Sidebar";
import { TicketyLogo } from "@/components/layout/TicketyLogo";
import { Button } from "@/components/ui";
import { api, APIError, queryClient } from "@/lib/api";
import { getCurrentNavigationItem } from "@/lib/navigation";
import type { AuthContext } from "@/lib/types";

const PUBLIC_ROUTES = ["/login", "/portal"];

function isPublicRoute(pathname: string) {
  return PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

function crossesAuthorizationBoundary(previous: AuthContext, next: AuthContext) {
  const previousRole = typeof previous.role === "string" ? previous.role.toLowerCase() : "";
  const nextRole = typeof next.role === "string" ? next.role.toLowerCase() : "";
  return previous.id !== next.id
    || previousRole !== nextRole
    || previous.is_active !== next.is_active
    || previous.auth_kind !== next.auth_kind
    || previous.app_mode !== next.app_mode;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <SessionGate key={pathname} pathname={pathname}>{children}</SessionGate>;
}

function SessionGate({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<"checking" | "retrying" | "error" | AuthContext>("checking");
  const retryButton = useRef<HTMLButtonElement>(null);
  const focusContent = useRef(false);
  const navigationRef = useRef<HTMLDialogElement>(null);
  const checking = session === "checking" || session === "retrying";

  useEffect(() => {
    if (isPublicRoute(pathname)) {
      queryClient.clear();
      return;
    }
    if (!checking) return;

    let cancelled = false;
    api.getAuthMe()
      .then((context) => {
        if (cancelled) return;
        const previous = queryClient.getQueryData<AuthContext>(["auth-me"]);
        if (previous && crossesAuthorizationBoundary(previous, context)) {
          queryClient.clear();
        }
        queryClient.setQueryData(["auth-me"], context);
        focusContent.current = retryButton.current?.matches(":focus") ?? false;
        setSession(context);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        queryClient.clear();
        if (error instanceof APIError && error.status === 401) {
          const destination = `${window.location.pathname}${window.location.search}`;
          router.replace(`/login?next=${encodeURIComponent(destination)}`);
          return;
        }
        setSession("error");
      });
    return () => {
      cancelled = true;
    };
  }, [checking, pathname, router]);

  if (isPublicRoute(pathname)) return <>{children}</>;

  if (session === "checking") {
    return (
      <main className="tickety-ambient grid min-h-screen place-items-center" aria-busy="true">
        <div className="flex flex-col items-center gap-4 text-sm text-ink-500">
          <TicketyLogo size="lg" />
          <span role="status">Checking your session…</span>
        </div>
      </main>
    );
  }

  if (session === "error" || session === "retrying") {
    const retrying = session === "retrying";
    return (
      <main className="tickety-ambient grid min-h-dvh place-items-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-linen-400 bg-white p-5 text-center shadow-[var(--shadow-raised)] sm:p-7">
          <TicketyLogo size="lg" />
          <div role={retrying ? "status" : "alert"} aria-atomic="true">
            <h1 className="mt-4 text-lg font-semibold text-ink-700">
              {retrying ? "Checking your session…" : "Session check failed"}
            </h1>
            <p id="session-message" className="mt-2 text-sm leading-6 text-ink-500">
              {retrying ? "This may take a moment." : "Check your connection and try again."}
            </p>
          </div>
          <p className="mt-1 text-sm leading-6 text-ink-500">Your workspace stays hidden until we verify your session.</p>
          <Button
            ref={retryButton}
            size="lg"
            className="mt-5 w-full max-w-60 aria-disabled:cursor-wait"
            aria-describedby="session-message"
            aria-busy={retrying}
            aria-disabled={retrying}
            onClick={retrying ? undefined : () => setSession("retrying")}
          >
            {retrying ? "Please wait…" : "Retry session check"}
          </Button>
        </div>
      </main>
    );
  }

  const authContext = session;
  const currentNavigationItem = getCurrentNavigationItem(pathname);

  function focusAfterRetry(content: HTMLElement | null) {
    if (!content || !focusContent.current) return;
    focusContent.current = false;
    content.focus({ preventScroll: true });
  }

  return (
    <AppExperience realtimeEnabled={authContext?.auth_kind === "session"}>
      <div className="tickety-ambient min-h-screen [--app-sidebar-width:15rem]">
        <a
          href="#main-content"
          className="fixed left-4 top-3 z-[70] -translate-y-20 rounded-md bg-ink-700 px-3 py-2 text-sm font-semibold text-white shadow-lg transition-transform focus:translate-y-0 focus:outline-none focus:ring-2 focus:ring-white"
        >
          Skip to content
        </a>

        <Sidebar ref={navigationRef} />

        <div className="flex min-h-screen w-full min-w-0 flex-col lg:pl-[var(--app-sidebar-width)]">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-linen-300 bg-linen-50/95 px-4 shadow-[0_1px_0_rgba(1,13,27,0.02)] backdrop-blur-md lg:hidden">
            <Link
              href="/"
              className="min-w-0 rounded-md focus:outline-none focus:ring-2 focus:ring-clay-400"
            >
              <TicketyLogo size="sm" />
              <span className="mt-1 block max-w-[8.5rem] whitespace-normal break-words text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400 [overflow-wrap:anywhere]">
                {currentNavigationItem?.label || "Workspace"}
              </span>
            </Link>
            <div className="flex items-center gap-2">
              {authContext?.auth_kind === "demo_fallback" && (
                <LoginLink className="whitespace-nowrap max-[360px]:px-2 max-[360px]:[&_svg]:hidden border-linen-400 bg-white text-ink-700 shadow-sm hover:bg-linen-200" />
              )}
              <SidebarTrigger dialogRef={navigationRef} />
            </div>
          </header>

          <main
            id="main-content"
            ref={focusAfterRetry}
            aria-label={currentNavigationItem?.label || "Workspace"}
            tabIndex={-1}
            className="min-w-0 flex-1 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
          >
            <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
              {children}
            </div>
          </main>
          <Footer />
        </div>
      </div>
    </AppExperience>
  );
}
