import type { Metadata } from "next";
import Link from "next/link";
import { auth, isSafeRedirect, signIn } from "@/lib/auth";
import { redirect } from "next/navigation";
import { GithubLogo } from "@phosphor-icons/react/dist/ssr";
// Note: Form submission loading states (isLoading / isPending) are handled natively by SignInSubmitButton
import { SignInSubmitButton } from "./SignInSubmitButton";

export const metadata: Metadata = {
  title: "Sign In — SkillOS Labs Inc",
  description: "Sign in to SkillOS Labs Inc with your GitHub account.",
};

function authenticationErrorMessage(errorCode: string): string {
  if (errorCode === "MissingCSRF") {
    return "Your sign-in session expired or was opened on a different domain. Start again from this page.";
  }

  if (errorCode === "AccessDenied") {
    return "Your provider approved sign-in, but SkillOS Labs Inc could not complete account setup. Please try again shortly.";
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
  const redirectTo = isSafeRedirect(params.from) ? params.from! : "/dashboard";
  const googleSignInConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );

  // Already signed in — redirect
  if (session) redirect(redirectTo);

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
          await signIn("github", { redirectTo });
        }}>
          <SignInSubmitButton
            className="btn btn--primary btn--lg"
            id="github-signin-btn"
            style={{ width: "100%", justifyContent: "center", gap: "var(--space-3)" }}
          >
            <GithubLogo size={20} weight="fill" />
            Continue with GitHub
          </SignInSubmitButton>
        </form>

        {googleSignInConfigured && (
          <form action={async () => {
            "use server";
            await signIn("google", { redirectTo });
          }} style={{ marginTop: "var(--space-3)" }}>
            <SignInSubmitButton
              className="btn btn--secondary btn--lg"
              id="google-signin-btn"
              style={{ width: "100%", justifyContent: "center", gap: "var(--space-3)" }}
            >
              Continue with Google
            </SignInSubmitButton>
          </form>
        )}

        <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-6)" }}>
          By signing in, you agree to our{" "}
          <Link href="/terms" style={{ color: "var(--text-secondary)" }}>Terms of Service</Link>{" "}
          and{" "}
          <Link href="/privacy" style={{ color: "var(--text-secondary)" }}>Privacy Policy</Link>.
          <br />Free-plan activation limits depend on skill access; see{" "}
          <Link href="/pricing" style={{ color: "var(--text-secondary)" }}>current plan details</Link>.
          You can create an account without entering payment details.
        </p>
      </div>
    </div>
  );
}
