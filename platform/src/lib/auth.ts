/**
 * SkillOS Platform — NextAuth.js v5 Configuration
 *
 * GitHub OAuth → free plan subscription auto-created on first sign-in.
 * Session includes: userId, plan, orgId (if team), role.
 *
 * Database: Prisma adapter (SQLite dev → PostgreSQL prod).
 */

import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { isConfiguredAdminGitHubHandle, normalizeGitHubHandle } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { sendWelcomeEmail } from "@/lib/email";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";

/**
 * Emits actionable Auth.js failures to the server log without serializing OAuth
 * tokens, provider profile data, or database connection details.
 */
type AuthLogDetails = Record<string, boolean | string | number>;

function logAuthStage(stage: string, details: AuthLogDetails = {}): void {
  const serializedDetails = Object.entries(details)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(" ");

  console.info(`[auth] stage=${stage}${serializedDetails ? ` ${serializedDetails}` : ""}`);
}

function sanitizedAuthErrorMessage(error: unknown): string {
  const errorMessage = error instanceof Error ? error.message : String(error);

  return errorMessage
    .replace(/postgres(?:ql)?:\/\/[^\s)]+/gi, "postgresql://REDACTED")
    .replace(/\b(access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret)\s*[:=]\s*[^\s,]+/gi, "$1=REDACTED")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g, "REDACTED_JWT");
}

function logAuthFailure(stage: string, error: unknown): void {
  const errorName = error instanceof Error ? error.name : typeof error;
  console.error(
    `[auth] stage=${stage} error=${errorName} message=${sanitizedAuthErrorMessage(error)}`,
  );
}

function logAuthError(authError: Error): void {
  const errorWithAuthMetadata = authError as Error & {
    type?: unknown;
    cause?: unknown;
  };
  const errorCode = typeof errorWithAuthMetadata.type === "string"
    ? errorWithAuthMetadata.type
    : authError.name;
  const underlyingError = errorWithAuthMetadata.cause instanceof Error
    ? errorWithAuthMetadata.cause
    : authError;

  logAuthFailure(`authjs:${errorCode}`, underlyingError);
}

logAuthStage("configuration", {
  authSecretConfigured: Boolean(process.env.AUTH_SECRET),
  databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
  githubClientConfigured: Boolean(process.env.GITHUB_ID && process.env.GITHUB_SECRET),
  googleClientConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
});

/**
 * Ensures redirect destinations are internal relative paths.
 * Blocks external domains (CWE-601), protocol-relative schemes (//evil.com),
 * and Windows backslash bypasses (/\evil.com).
 */
export function isSafeRedirect(value: string | null | undefined): boolean {
  if (!value) return false;
  if (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) {
    return true;
  }
  return false;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    GitHub({
      clientId: process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
      profile(profile) {
        return {
          id: profile.id.toString(),
          githubId: profile.id.toString(),
          name: profile.name ?? profile.login,
          email: profile.email,
          image: profile.avatar_url,
          githubHandle: profile.login,
          bio: profile.bio ?? null,
        };
      },
    }),
    Google({
      clientId: (process.env.GOOGLE_CLIENT_ID?.trim().replace(/\.coma$/, ".com"))!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim()!,
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email,
          image: profile.picture,
          // Google doesn't provide a GitHub handle or bio by default
          githubHandle: null,
          bio: null,
        };
      },
    }),
  ],

  callbacks: {
    async signIn({ account, profile, user }) {
      logAuthStage("sign-in-callback", {
        provider: account?.provider ?? "unknown",
        accountPresent: Boolean(account),
      });

      // Platform administration is fail-closed: only a GitHub account whose
      // handle is explicitly listed in server-only configuration can hold it.
      // A Google account can never obtain or retain this role through sign-in.
      const githubHandle = account?.provider === "github"
        ? normalizeGitHubHandle((profile as { login?: unknown } | undefined)?.login)
        : null;
      const role = githubHandle && isConfiguredAdminGitHubHandle(githubHandle) ? "admin" : "user";
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { role, ...(githubHandle ? { githubHandle } : {}) },
        });
        logAuthStage("admin-role-synchronized", {
          provider: account?.provider ?? "unknown",
          configuredAdmin: role === "admin",
        });
      } catch (error) {
        // Do not let a sign-in succeed with a stale administrative role.
        logAuthFailure("admin-role-synchronization", error);
        return false;
      }
      return true;
    },

    async session({ session, user }) {
      // Enrich session with plan, role, orgId from DB
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          role: true,
          githubHandle: true,
          subscription: {
            select: {
              id: true, plan: true, status: true, verticalAddons: true,
              paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true,
            },
          },
          orgMemberships: {
            where: { joinedAt: { not: null } },
            select: { orgId: true, role: true, org: { select: { slug: true } } },
            take: 1, // Primary org
          },
        },
      });

      if (dbUser) {
        session.user.id = dbUser.id;
        // The persisted role is necessary for auditability, but the configured
        // GitHub allowlist remains the live authorization gate. This makes a
        // handle removal effective for existing sessions after a server reload.
        const isAdmin = dbUser.role === "admin" && isConfiguredAdminGitHubHandle(dbUser.githubHandle);
        if (!isAdmin) {
          await expireOneOffPaystackPeriodIfNeeded(dbUser.subscription);
        }
        const effectivePlan = isAdmin
          ? "enterprise"
          : effectivePlanAfterOneOffPaystackExpiry(dbUser.subscription) as "free" | "pro" | "team" | "enterprise";
        session.user.role = isAdmin ? "admin" : "user";
        // Admin role gets an automatic free pass across all premium and enterprise features
        session.user.plan = effectivePlan;
        session.user.planStatus = isAdmin ? "active" : (dbUser.subscription?.status ?? "active");
        session.user.verticalAddons = isAdmin
          ? ["healthcare", "fintech", "legal", "cybersecurity"]
          : (effectivePlan !== "free" && dbUser.subscription?.verticalAddons
              ? dbUser.subscription.verticalAddons.split(",").filter(Boolean)
              : []);
        session.user.orgId = dbUser.orgMemberships[0]?.orgId ?? null;
        session.user.orgSlug = dbUser.orgMemberships[0]?.org?.slug ?? null;
        session.user.orgRole = (dbUser.orgMemberships[0]?.role ?? null) as "owner" | "admin" | "member" | null;
      } else {
        logAuthStage("session-user-missing");
      }

      return session;
    },

    async redirect({ url, baseUrl }) {
      if (isSafeRedirect(url)) {
        return `${baseUrl}${url}`;
      }
      try {
        const parsed = new URL(url);
        if (parsed.origin === baseUrl && isSafeRedirect(parsed.pathname + parsed.search + parsed.hash)) {
          return url;
        }
      } catch {
        // malformed URL
      }
      return `${baseUrl}/dashboard`;
    },
  },

  events: {
    async createUser({ user }) {
      // Auto-create free subscription when a new user is created in the database
      if (user.id) {
        logAuthStage("subscription-provision-start");
        // Events can be retried. The unique userId constraint makes this safe
        // for both retries and pre-existing users imported by an administrator.
        try {
          await prisma.subscription.upsert({
            where: { userId: user.id },
            create: { userId: user.id, plan: "free", status: "active" },
            update: {},
          });
          logAuthStage("subscription-provision-complete");
        } catch (error) {
          logAuthFailure("subscription-provision", error);
          throw error;
        }

        // Fire-and-forget: a failed welcome email must never abort account creation.
        sendWelcomeEmail({ email: user.email, name: user.name }).catch((err) =>
          logAuthFailure("welcome-email", err)
        );
      }
    },

    async linkAccount({ account }) {
      logAuthStage("account-link-complete", { provider: account.provider });
    },

    async signIn({ account, isNewUser }) {
      logAuthStage("sign-in-complete", {
        provider: account?.provider ?? "unknown",
        isNewUser: Boolean(isNewUser),
      });
    },
  },

  pages: {
    signIn: "/login",
    error: "/login",
  },

  logger: {
    error: logAuthError,
  },
  session: { strategy: "database" },
  trustHost: true,
});
