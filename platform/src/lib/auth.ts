/**
 * SkillOS Labs Inc Platform — NextAuth.js v5 Configuration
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
import type { Adapter } from "next-auth/adapters";
import { isAccountActive } from "@/lib/account-status";
import { isConfiguredAdminEmail, isConfiguredAdminGitHubHandle, isConfiguredAdminUser, normalizeGitHubHandle } from "@/lib/admin-access";
import { isSafeRedirect } from "@/lib/auth-redirect-policy";
import { prisma } from "@/lib/prisma";
import { isFounderPlanSelectionActive, resolveEffectivePlan, resolveFounderSelectedPlan } from "@/lib/plan-registry";
import { sendWelcomeEmail } from "@/lib/email";
import { recordUserAttributionOnSignup, emitServerFunnelEvent } from "@/lib/analytics";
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

type OAuthProfileForAdminSync = {
  login?: unknown;
  email?: unknown;
  email_verified?: unknown;
};

/** Promote only the canonical user that Auth.js has already linked to this OAuth subject. */
async function syncConfiguredAdminForLinkedProvider(
  userId: string,
  account: { provider: string; providerAccountId: string },
  profile: unknown,
): Promise<void> {
  const linkedAccount = await prisma.account.findUnique({
    where: {
      provider_providerAccountId: {
        provider: account.provider,
        providerAccountId: account.providerAccountId,
      },
    },
    select: { userId: true },
  });
  if (!linkedAccount || linkedAccount.userId !== userId) return;

  const oauthProfile = (profile ?? {}) as OAuthProfileForAdminSync;
  if (account.provider === "github") {
    const githubHandle = normalizeGitHubHandle(oauthProfile.login);
    const isAllowlisted = githubHandle && isConfiguredAdminGitHubHandle(githubHandle);
    await prisma.user.update({
      where: { id: userId },
      data: {
        githubId: account.providerAccountId,
        ...(githubHandle ? { githubHandle } : {}),
      },
    });
    if (isAllowlisted) {
      await prisma.user.updateMany({ where: { id: userId, role: { not: "platform_owner" } }, data: { role: "admin" } });
    }
    logAuthStage("linked-github-identity-synchronized", {
      configuredAdmin: Boolean(isAllowlisted),
    });
    return;
  }

  if (
    account.provider === "google" &&
    oauthProfile.email_verified === true &&
    isConfiguredAdminEmail(oauthProfile.email)
  ) {
    await prisma.user.updateMany({ where: { id: userId, role: { not: "platform_owner" } }, data: { role: "admin" } });
    logAuthStage("linked-google-admin-synchronized", { configuredAdmin: true });
  }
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
export { isSafeRedirect } from "@/lib/auth-redirect-policy";

const prismaAdapter = PrismaAdapter(prisma);
const suspensionAwareAdapter: Adapter = {
  ...prismaAdapter,
  async getSessionAndUser(sessionToken) {
    const sessionRecord = await prismaAdapter.getSessionAndUser?.(sessionToken);
    if (!sessionRecord) return null;

    const account = await prisma.user.findUnique({
      where: { id: sessionRecord.user.id },
      select: { accountStatus: true },
    });
    if (!isAccountActive(account?.accountStatus)) {
      logAuthStage("suspended-session-rejected");
      return null;
    }
    return sessionRecord;
  },
};

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: suspensionAwareAdapter,
  providers: [
    GitHub({
      clientId: process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
      // Cross-provider linking must require an authenticated, explicit linking flow.
      // Matching email addresses alone do not prove control of an existing account.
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
      clientId: (process.env.GOOGLE_CLIENT_ID?.trim().replace(/\.coma$/, ".com")) ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
      // Cross-provider linking must require an authenticated, explicit linking flow.
      // Matching email addresses alone do not prove control of an existing account.
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email,
          image: profile.picture,
          // Google accounts do not provide GitHub identity
          githubHandle: null,
          bio: null,
          role: "user",
        };
      },
    }),
  ],

  callbacks: {
    async signIn({ account, profile }) {
      logAuthStage("sign-in-callback", {
        provider: account?.provider ?? "unknown",
        accountPresent: Boolean(account),
      });
      if (account) {
        try {
          // Before Auth.js links an OAuth subject, this lookup is empty. That
          // prevents an unlinked provider with a matching email from changing roles.
          const existingAccount = await prisma.account.findUnique({
            where: {
              provider_providerAccountId: {
                provider: account.provider,
                providerAccountId: account.providerAccountId,
              },
            },
            select: { userId: true },
          });
          if (existingAccount) {
            const linkedUser = await prisma.user.findUnique({
              where: { id: existingAccount.userId },
              select: { accountStatus: true },
            });
            if (!isAccountActive(linkedUser?.accountStatus)) {
              logAuthStage("suspended-oauth-login-rejected", { provider: account.provider });
              return false;
            }
            await syncConfiguredAdminForLinkedProvider(existingAccount.userId, account, profile);
          }
        } catch (error) {
          logAuthFailure("linked-provider-role-synchronization", error);
        }
      }
      return true;
    },

    async session({ session, user }) {
      // Enrich session with plan, role, orgId from DB
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          role: true,
          platformOwnership: { select: { id: true } },
          founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
          githubHandle: true,
          githubId: true,
          accounts: { select: { provider: true, providerAccountId: true } },
          accessOverrides: {
            where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { plan: true },
          },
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

        // Self-healing subscription provisioning if createUser event has not completed yet
        if (!dbUser.subscription) {
          try {
            await prisma.subscription.upsert({
              where: { userId: dbUser.id },
              create: { userId: dbUser.id, plan: "free", status: "active" },
              update: {},
            });
            logAuthStage("session-subscription-self-healed", { userId: dbUser.id });
          } catch (subErr) {
            logAuthFailure("session-subscription-self-healing", subErr);
          }
        }

        // Owner is an explicit persisted capability; ordinary admin allowlists
        // cannot create or overwrite it. Resolve from the DB on each session.
        const isOwner = Boolean(dbUser.platformOwnership);
        const isAdmin = !isOwner && isConfiguredAdminUser(dbUser);
        await expireOneOffPaystackPeriodIfNeeded(dbUser.subscription);
        const subscriptionPlan = effectivePlanAfterOneOffPaystackExpiry(dbUser.subscription) as "free" | "pro" | "team" | "enterprise";
        const activeOverridePlan = dbUser.accessOverrides[0]?.plan;
        const founderSelection = dbUser.founderSubscriptionSelection
          ? { plan: dbUser.founderSubscriptionSelection.selectedPlan, startsAt: dbUser.founderSubscriptionSelection.startsAt, endsAt: dbUser.founderSubscriptionSelection.endsAt }
          : null;
        const effectivePlan = isOwner
          ? resolveFounderSelectedPlan(subscriptionPlan, activeOverridePlan, founderSelection)
          : resolveEffectivePlan(subscriptionPlan, activeOverridePlan);
        session.user.role = isOwner ? "platform_owner" : isAdmin ? "admin" : "user";
        session.user.plan = effectivePlan;
        session.user.founderAccess = isOwner;
        session.user.planAccessSource = isOwner && isFounderPlanSelectionActive(founderSelection)
          ? "founder_selection"
          : activeOverridePlan ? "administrative_override" : "billing_subscription";
        session.user.planStatus = dbUser.subscription?.status ?? "active";
        session.user.verticalAddons = effectivePlan !== "free" && dbUser.subscription?.verticalAddons
          ? dbUser.subscription.verticalAddons.split(",").filter(Boolean)
          : [];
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
        }

        // Fire-and-forget: a failed welcome email must never abort account creation.
        sendWelcomeEmail({ email: user.email, name: user.name }).catch((err) =>
          logAuthFailure("welcome-email", err)
        );

        // Brief 10: Record campaign attribution if consent was granted
        recordUserAttributionOnSignup(user.id).catch((err) =>
          logAuthFailure("signup-attribution", err)
        );
        emitServerFunnelEvent("signup_completed", { userId: user.id });
      }
    },

    async linkAccount({ user, account, profile }) {
      try {
        if (user.id) {
          await syncConfiguredAdminForLinkedProvider(user.id, account, profile);
        }
      } catch (error) {
        logAuthFailure("linked-provider-role-synchronization", error);
      }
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
