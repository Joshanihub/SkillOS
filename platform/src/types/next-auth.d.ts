/**
 * SkillOS Labs Inc Platform — NextAuth Session Type Augmentation
 *
 * Extends the default Session/User types to include
 * plan, role, org context, and vertical addons.
 */

import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: "user" | "admin" | "platform_owner";
      plan: "free" | "pro" | "team" | "enterprise";
      planStatus: string;
      founderAccess: boolean;
      planAccessSource: "billing_subscription" | "administrative_override" | "founder_selection";
      verticalAddons: string[];
      orgId: string | null;
      orgSlug: string | null;
      orgRole: "owner" | "admin" | "member" | null;
    };
  }

  interface User {
    githubId?: string;
    githubHandle?: string | null;
    bio?: string | null;
  }
}
