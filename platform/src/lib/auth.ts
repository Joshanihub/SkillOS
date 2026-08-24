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
import { prisma } from "@/lib/prisma";

/**
 * Emits actionable Auth.js failures to the server log without serializing OAuth
 * tokens, provider profile data, or database connection details.
 */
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

  console.error(
    `[auth] code=${errorCode} message=${underlyingError.message}`,
  );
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
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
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
    async session({ session, user }) {
      // Enrich session with plan, role, orgId from DB
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          role: true,
          subscription: { select: { plan: true, status: true, verticalAddons: true } },
          orgMemberships: {
            where: { joinedAt: { not: null } },
            select: { orgId: true, role: true, org: { select: { slug: true } } },
            take: 1, // Primary org
          },
        },
      });

      if (dbUser) {
        session.user.id = dbUser.id;
        session.user.role = dbUser.role as "user" | "admin";
        session.user.plan = (dbUser.subscription?.plan ?? "free") as "free" | "pro" | "team" | "enterprise";
        session.user.planStatus = dbUser.subscription?.status ?? "active";
        session.user.verticalAddons = dbUser.subscription?.verticalAddons
          ? dbUser.subscription.verticalAddons.split(",").filter(Boolean)
          : [];
        session.user.orgId = dbUser.orgMemberships[0]?.orgId ?? null;
        session.user.orgSlug = dbUser.orgMemberships[0]?.org?.slug ?? null;
        session.user.orgRole = (dbUser.orgMemberships[0]?.role ?? null) as "owner" | "admin" | "member" | null;
      }

      return session;
    },

    // Removed signIn callback since creating a subscription before the User exists causes a Prisma error.
  },

  events: {
    async createUser({ user }) {
      // Auto-create free subscription when a new user is created in the database
      if (user.id) {
        // Events can be retried. The unique userId constraint makes this safe
        // for both retries and pre-existing users imported by an administrator.
        await prisma.subscription.upsert({
          where: { userId: user.id },
          create: { userId: user.id, plan: "free", status: "active" },
          update: {},
        });
      }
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
