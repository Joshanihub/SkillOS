import type { Metadata } from "next";
import Link from "next/link";
import { auth, signIn } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Sign In — SkillOS",
  description: "Sign in to SkillOS with your GitHub account.",
};

function authenticationErrorMessage(errorCode: string): string {
  if (errorCode === "MissingCSRF") {
    return "Your sign-in session expired or was opened on a different domain. Start again from this page.";
  }

  if (errorCode === "AccessDenied") {
    return "Your provider approved sign-in, but SkillOS could not complete account setup. Please try again shortly.";
  }

  if (errorCode === "OAuthCallbackError") {
    return "The identity provider did not complete sign-in. Please try again.";
  }

  return "An error occurred. Please try again.";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; error?: string }>;
}) {
  const session = await auth();
  const params = await searchParams;
  const googleSignInConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );

  // Already signed in — redirect
  if (session) redirect(params.from ?? "/dashboard");

  return (
    <div
      style={{
        minHeight: "calc(100svh - 64px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-6)",
      }}
    >
      <div
        className="card card--glass animate-scale-in"
        style={{ width: "100%", maxWidth: 420, textAlign: "center", padding: "var(--space-10)" }}
      >
        <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", fontWeight: 800, marginBottom: "var(--space-2)" }}>
          Skill<span style={{ color: "var(--accent)" }}>OS</span>
        </div>
        <h1 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-3)" }}>Welcome back</h1>
        <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-8)" }}>
          Sign in with GitHub to access your skills, connectors, and dashboard.
        </p>

        {params.error && (
          <div
            style={{
              background: "var(--error-subtle)",
              border: "1px solid var(--error-border)",
              borderRadius: "var(--radius-md)",
              padding: "var(--space-3) var(--space-4)",
              marginBottom: "var(--space-5)",
              fontSize: "var(--text-sm)",
              color: "var(--error)",
            }}
            role="alert"
          >
            {authenticationErrorMessage(params.error)}
          </div>
        )}

        <form action={async () => {
          "use server";
          await signIn("github", { redirectTo: params.from ?? "/dashboard" });
        }}>
          <button
            type="submit"
            className="btn btn--primary btn--lg"
            id="github-signin-btn"
            style={{ width: "100%", justifyContent: "center", gap: "var(--space-3)" }}
          >
            <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
            </svg>
            Continue with GitHub
          </button>
        </form>

        {googleSignInConfigured && (
          <form action={async () => {
            "use server";
            await signIn("google", { redirectTo: params.from ?? "/dashboard" });
          }} style={{ marginTop: "var(--space-3)" }}>
            <button
              type="submit"
              className="btn btn--secondary btn--lg"
              id="google-signin-btn"
              style={{ width: "100%", justifyContent: "center", gap: "var(--space-3)" }}
            >
              Continue with Google
            </button>
          </form>
        )}

        <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-6)" }}>
          By signing in, you agree to our{" "}
          <Link href="/terms" style={{ color: "var(--text-secondary)" }}>Terms of Service</Link>{" "}
          and{" "}
          <Link href="/privacy" style={{ color: "var(--text-secondary)" }}>Privacy Policy</Link>.
          <br />Free tier includes 10 activations/day. No credit card required.
        </p>
      </div>
    </div>
  );
}
