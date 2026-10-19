/** Platform-wide role predicates. Subscription plans never grant these roles. */
export type PlatformRole = "user" | "admin" | "platform_owner";

export function isPlatformOwner(role: unknown): role is "platform_owner" {
  return role === "platform_owner";
}

export function canAccessOperationalAdmin(role: unknown): boolean {
  return role === "admin" || isPlatformOwner(role);
}

export function canManagePlatformOwnership(role: unknown): boolean {
  return isPlatformOwner(role);
}

export function hasFounderCapability(session: { user?: { role?: unknown } } | null | undefined): boolean {
  return Boolean(session?.user && canManagePlatformOwnership(session.user.role));
}
