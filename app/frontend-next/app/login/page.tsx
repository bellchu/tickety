"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { TicketyLogo } from "@/components/layout/TicketyLogo";
import { Alert, Button, IconButton } from "@/components/ui";
import { api, APIError, queryClient } from "@/lib/api";
import { hasActiveSession, safeNextPath, ssoErrorMessage, ssoLoginUrl } from "@/lib/sso-login";

const workspaceBenefits = [
  "Prioritize incidents, requests, and changes in one queue",
  "Keep ownership, service impact, and response targets visible",
  "Turn operational signals into clear next actions",
];

function revealSignInFailure(alert: HTMLDivElement | null) {
  const form = alert?.closest("form");
  if (form?.matches(":focus")) form.scrollIntoView({ block: "start" });
}

export default function LoginPage() {
  const router = useRouter();
  const [nextPath, setNextPath] = useState("/");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ssoRequested, setSsoRequested] = useState(false);
  const [ssoReady, setSsoReady] = useState(false);
  const [ssoConfigLoaded, setSsoConfigLoaded] = useState(false);
  const [ssoProvider, setSsoProvider] = useState("");
  const [ssoLoading, setSsoLoading] = useState(false);
  const [showPasswordLogin, setShowPasswordLogin] = useState(false);

  useEffect(() => {
    const search = window.location.search;
    const destination = safeNextPath(search);
    let cancelled = false;
    setNextPath(destination);

    const initializeLogin = async () => {
      const context = await api.getAuthMe().catch(() => null);
      if (cancelled) return;
      if (hasActiveSession(context)) {
        router.replace(destination);
        router.refresh();
        return;
      }

      setError(ssoErrorMessage(search));
      try {
        const config = await api.getSsoConfig();
        if (cancelled) return;
        setSsoRequested(config.enabled);
        setSsoReady(config.enabled && config.ready);
        setSsoProvider(config.provider);
        setShowPasswordLogin(!(config.enabled && config.ready));
      } catch {
        if (!cancelled) setShowPasswordLogin(true);
      } finally {
        if (!cancelled) setSsoConfigLoaded(true);
      }
    };

    void initializeLogin();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || ssoLoading) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.scrollIntoView({ block: "start" });
    setPasswordVisible(false);
    setLoading(true);
    setError("");

    try {
      await api.login(email, password);
      queryClient.clear();
      router.push(nextPath);
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof APIError && cause.status === 401
          ? "We couldn’t sign you in with those details. Check your email and password, then try again."
          : cause instanceof APIError && cause.status === 429
            ? "Too many sign-in attempts were made. Wait a moment before trying again."
            : "The sign-in service is temporarily unavailable. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSsoLogin = () => {
    setPasswordVisible(false);
    setSsoLoading(true);
    queryClient.clear();
    window.location.assign(ssoLoginUrl(nextPath));
  };

  const passwordFormVisible = ssoConfigLoaded && showPasswordLogin;
  const failure = error && (
    <Alert
      ref={revealSignInFailure}
      id="sign-in-error"
      variant="danger"
      title="Sign-in failed"
      density="compact"
      className={passwordFormVisible ? undefined : "mb-5"}
    >
      {error}
    </Alert>
  );

  return (
    <main className="tickety-ambient min-h-svh p-3 sm:p-5 lg:p-6">
      <div className="relative mx-auto grid min-h-[calc(100svh-1.5rem)] w-full max-w-[1440px] overflow-hidden rounded-xl border border-linen-400 bg-white shadow-[0_24px_80px_rgba(1,13,27,0.13)] before:absolute before:inset-x-0 before:top-0 before:z-20 before:h-[3px] before:[background:var(--brand-accent)] sm:min-h-[calc(100svh-2.5rem)] lg:min-h-[calc(100svh-3rem)] lg:grid-cols-[minmax(0,1.05fr)_minmax(440px,0.95fr)]">
        <section className="relative hidden overflow-hidden bg-[#010D1B] px-12 py-11 text-white lg:flex lg:flex-col" aria-label="Tickety OPS Tower product overview">
          <div className="absolute -right-24 -top-28 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl" aria-hidden="true" />
          <div className="absolute -bottom-36 left-1/4 h-96 w-96 rounded-full bg-[#14B8A6]/10 blur-3xl" aria-hidden="true" />

          <div className="relative z-10">
            <TicketyLogo inverse size="xl" />
          </div>

          <div className="relative z-10 my-auto max-w-xl py-16">
            <div className="mb-6 inline-flex items-center gap-2 border border-white/15 bg-white/[0.06] px-3 py-1.5 font-mono text-[10px] font-medium tracking-[0.14em] text-white/75">
              <span className="tickety-accent h-1.5 w-1.5 rounded-full" aria-hidden="true" />
              OPERATIONS, IN FOCUS
            </div>
            <h2 className="max-w-lg text-4xl font-semibold leading-[1.08] tracking-[-0.035em] xl:text-5xl">
              Move support work forward with confidence.
            </h2>
            <p className="mt-6 max-w-lg text-base leading-7 text-[#C9CDD3]">
              Tickety OPS Tower gives service teams a calm, shared view of the work that needs attention now—and the context to act on it.
            </p>

            <ul className="mt-9 space-y-4" aria-label="Workspace capabilities">
              {workspaceBenefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-3 text-sm leading-6 text-[#E6E9EE]">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-teal-400/15 text-teal-300" aria-hidden="true">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative z-10 flex items-center gap-2 text-xs text-[#979DA5]">
            <ShieldCheck className="h-4 w-4 text-teal-300" aria-hidden="true" />
            Access is protected by your organization’s authentication policy.
          </div>
        </section>

        <section className="flex items-center justify-center bg-white px-5 py-6 sm:px-12 sm:py-10 lg:px-16 xl:px-24">
          <div className="w-full max-w-md">
            <div className="mb-6 sm:mb-10 lg:hidden">
              <TicketyLogo size="xl" />
            </div>

            <div className="mb-5 sm:mb-8">
              <p className="mb-3 hidden text-xs font-semibold uppercase tracking-[0.14em] text-semantic-primary sm:block">Secure workspace</p>
              <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink-700 sm:text-4xl">Welcome back</h1>
              <p className="mt-2 text-sm leading-5 text-ink-500 sm:mt-3 sm:leading-6">Sign in to your service operations workspace.</p>
            </div>

            {!ssoConfigLoaded && (
              <Button className="w-full" size="lg" variant="secondary" pending pendingLabel="Loading sign-in options…">
                Loading sign-in options…
              </Button>
            )}

            {ssoReady && (
              <>
                <Button
                  className="w-full"
                  size="lg"
                  variant="secondary"
                  onClick={handleSsoLogin}
                  disabled={loading}
                  pending={ssoLoading}
                  pendingLabel="Connecting…"
                  leadingIcon={<ShieldCheck className="h-4 w-4" />}
                >
                  Continue with {ssoProvider || "SSO"}
                </Button>
                {!showPasswordLogin && (
                  <Button
                    className="mt-3 w-full"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowPasswordLogin(true)}
                  >
                    Use email and password instead
                  </Button>
                )}
              </>
            )}

            {ssoConfigLoaded && ssoRequested && !ssoReady && (
              <Alert variant="warning" title="Single sign-on needs attention" className="mb-5">
                Your administrator has enabled SSO, but its deployment configuration is incomplete. Local sign-in remains available.
              </Alert>
            )}

            {!passwordFormVisible && failure}

            {showPasswordLogin && ssoReady && (
              <div className="my-6 flex items-center gap-4" aria-hidden="true">
                <div className="h-px flex-1 bg-linen-400" />
                <span className="text-xs font-medium uppercase tracking-wider text-ink-400">local account</span>
                <div className="h-px flex-1 bg-linen-400" />
              </div>
            )}

            {passwordFormVisible && <form
              onSubmit={handleSubmit}
              tabIndex={-1}
              aria-label="Email and password sign-in"
              aria-describedby={error ? "sign-in-error" : undefined}
              aria-busy={loading}
              className="scroll-mt-3 space-y-4 rounded-lg [overflow-anchor:none] sm:space-y-5 [@media(max-height:360px)]:space-y-2"
            >
              {failure}
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-semibold text-ink-600">Work email</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="min-h-11 w-full rounded-md border border-linen-500 bg-white px-3 text-base text-ink-700 placeholder:text-ink-400 focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:text-sm"
                  placeholder="you@example.com"
                  autoComplete="username"
                  inputMode="email"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-2 block text-sm font-semibold text-ink-600">Password</label>
                <div className="flex items-center rounded-md border border-linen-500 bg-white focus-within:border-clay-500 focus-within:ring-2 focus-within:ring-blue-200">
                  <input
                    id="password"
                    name="password"
                    type={passwordVisible ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="min-h-11 min-w-0 flex-1 rounded-md bg-white px-3 text-base text-ink-700 placeholder:text-ink-400 focus:outline-none sm:text-sm"
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                  <IconButton
                    type="button"
                    size="lg"
                    aria-controls="password"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    icon={passwordVisible ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                    disabled={loading || ssoLoading}
                    onClick={() => setPasswordVisible(visible => !visible)}
                  />
                </div>
              </div>

              <Button
                className="w-full"
                size="lg"
                type="submit"
                pending={loading}
                pendingLabel="Signing in…"
                trailingIcon={<ArrowRight className="h-4 w-4" />}
              >
                Sign in
              </Button>
            </form>}

            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-linen-400 bg-linen-100 p-3 text-xs leading-5 text-ink-500 sm:mt-8 sm:gap-3 sm:px-4">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
              <p>Use your organization’s credentials. Contact your administrator if you need help signing in.</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
