import Link from "next/link";
import { useRef } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Alert, Button, EmptyState } from "@/components/ui";
import type { AuthContext, EmailProviderStatus } from "@/lib/types";

interface EmailStatusProps {
  auth: UseQueryResult<AuthContext>;
  status: UseQueryResult<EmailProviderStatus>;
  allowed: boolean;
  online: boolean;
  pending: boolean;
}

export function EmailStatus({ auth, status, allowed, online, pending }: EmailStatusProps) {
  const region = useRef<HTMLElement>(null);

  function retry(check: UseQueryResult<AuthContext | EmailProviderStatus>) {
    region.current?.focus({ preventScroll: true });
    region.current?.scrollIntoView({ block: "start" });
    void check.refetch();
  }

  function notice() {
    if (!allowed && auth.isPaused) {
      return <Alert title="Email offline">Your access check will resume when you reconnect.</Alert>;
    }
    if (auth.isPending || (auth.isError && auth.isFetching)) {
      return <Alert title="Checking email access…" />;
    }
    if (auth.isError) {
      return (
        <Alert variant="danger" title="Email access could not be checked" action={<Button size="sm" variant="secondary" onClick={() => retry(auth)}>Retry access check</Button>}>
          Your session could not be verified. Recipient details are hidden.
        </Alert>
      );
    }
    if (!allowed) {
      const signIn = auth.data?.auth_kind === "demo_fallback";
      return (
        <EmptyState
          className="mx-auto min-h-80 max-w-2xl"
          icon={<ShieldCheck className="h-5 w-5" />}
          title={signIn ? "Sign in to send email" : "Email access is unavailable"}
          description={auth.data?.app_mode === "demo" ? "Only a signed-in administrator can send email in demo mode." : "An active agent, supervisor, or administrator session is required."}
          action={signIn ? <Link href="/login?next=/email" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-semantic-primary px-4 text-sm font-semibold text-white">Sign in</Link> : undefined}
        />
      );
    }
    if (!online) {
      return (
        <Alert title="Email offline" density="compact">
          {pending ? "Waiting for the provider to confirm delivery." : "You can edit your draft. Sending requires a connection."}
        </Alert>
      );
    }
    if (status.isPending || (status.isError && status.isFetching)) {
      return <Alert title="Checking email status…" />;
    }
    if (status.isError) {
      return (
        <Alert variant="danger" title="Email status unavailable" action={<Button size="sm" variant="secondary" onClick={() => retry(status)}>Retry</Button>}>
          Tickety OPS Tower could not confirm whether SendGrid is configured.
        </Alert>
      );
    }
    if (status.data.configured) {
      return (
        <Alert variant="success" title="SendGrid is ready">
          Messages are sent from the verified {status.data.from_name || "Tickety OPS Tower"} sender. Recipient addresses remain private from one another.
        </Alert>
      );
    }
    const isAdmin = auth.data?.role.toLowerCase() === "admin";
    return (
      <Alert variant="warning" title="SendGrid setup required" action={isAdmin ? <Link href="/settings#settings-email" className="text-xs font-semibold text-semantic-primary hover:underline">Configure email</Link> : undefined}>
        An administrator must save a SendGrid API key and verified sender email before messages can be sent.
      </Alert>
    );
  }

  return (
    <section ref={region} aria-label="Email status" tabIndex={-1} className="scroll-mt-20 rounded-xl">
      {notice()}
    </section>
  );
}
