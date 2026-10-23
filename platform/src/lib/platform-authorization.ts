import { prisma } from "@/lib/prisma";
import { isConfiguredAdminUser } from "@/lib/admin-access";
import {
  OPERATIONAL_ADMIN_CAPABILITIES,
  type OperationalAdminCapability,
} from "./platform-capabilities";

export { OPERATIONAL_ADMIN_CAPABILITIES } from "./platform-capabilities";
export type { OperationalAdminCapability } from "./platform-capabilities";

/** Platform-wide role predicates. Subscription plans never grant these roles. */
export type PlatformRole = "user" | "admin" | "platform_owner";

export function isOperationalAdminCapability(value: unknown): value is OperationalAdminCapability {
  return typeof value === "string" && OPERATIONAL_ADMIN_CAPABILITIES.includes(value as OperationalAdminCapability);
}

export function decideOperationalCapabilityAccess(input: {
  currentRole: unknown;
  ownsPlatform: boolean;
  hasGrant: boolean;
  accountActive: boolean;
}): boolean {
  if (!input.accountActive) return false;
  if (input.ownsPlatform) return true;
  return input.currentRole === "admin" && input.hasGrant;
}

/** Rechecks persisted role and ownership so stale sessions cannot retain access. */
export async function hasOperationalAdminCapability(
  userId: string,
  capability: OperationalAdminCapability,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      email: true,
      githubHandle: true,
      githubId: true,
      accountStatus: true,
      platformOwnership: { select: { id: true } },
      accounts: { select: { provider: true, providerAccountId: true } },
    },
  });
  if (!user) return false;
  const ownsPlatform = Boolean(user.platformOwnership);
  const isCurrentAdmin = isConfiguredAdminUser(user);
  const grant = !ownsPlatform && isCurrentAdmin
    ? await prisma.adminCapabilityGrant.findUnique({
      where: { userId_capability: { userId, capability } },
      select: { id: true },
    })
    : null;
  return decideOperationalCapabilityAccess({
    currentRole: ownsPlatform ? "platform_owner" : isCurrentAdmin ? "admin" : "user",
    ownsPlatform,
    hasGrant: Boolean(grant),
    accountActive: user.accountStatus === "active",
  });
}

export function isPlatformOwner(role: unknown): role is "platform_owner" {
  return role === "platform_owner";
}

export function canAccessOperationalAdmin(role: unknown): boolean {
  return isPlatformOwner(role);
}

export function canManagePlatformOwnership(role: unknown): boolean {
  return isPlatformOwner(role);
}

export function hasFounderCapability(session: { user?: { role?: unknown } } | null | undefined): boolean {
  return Boolean(session?.user && canManagePlatformOwnership(session.user.role));
}

export async function isPersistedPlatformOwner(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { accountStatus: true, platformOwnership: { select: { id: true } } },
  });
  return user?.accountStatus === "active" && Boolean(user.platformOwnership);
}
