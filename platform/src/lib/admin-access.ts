/**
 * Platform administration bootstrap path.
 * Administration is strictly restricted to:
 * 1. The primary admin GitHub handle: joshanihub (ADMIN_GITHUB_HANDLES)
 * 2. The single authoritative admin email: joshnn25072002@gmail.com (ADMIN_EMAIL)
 *
 * All other logins (including secondary Google test accounts) receive standard user privileges.
 * Both checks are case-insensitive and fail-closed.
 */
export const PRIMARY_ADMIN_EMAIL = "joshnn25072002@gmail.com";

export function normalizeGitHubHandle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/.test(normalized) ? normalized : null;
}

export function configuredAdminGitHubHandles(configuredHandles = process.env.ADMIN_GITHUB_HANDLES): Set<string> {
  return new Set(
    (configuredHandles ?? "joshanihub")
      .split(",")
      .map(normalizeGitHubHandle)
      .filter((handle): handle is string => handle !== null),
  );
}

export function isConfiguredAdminGitHubHandle(
  githubHandle: unknown,
  configuredHandles = process.env.ADMIN_GITHUB_HANDLES,
): boolean {
  const normalizedHandle = normalizeGitHubHandle(githubHandle);
  return normalizedHandle !== null && configuredAdminGitHubHandles(configuredHandles).has(normalizedHandle);
}

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export function isConfiguredAdminEmail(
  email: unknown,
  configuredAdminEmail = process.env.ADMIN_EMAIL ?? PRIMARY_ADMIN_EMAIL,
): boolean {
  const normalized = normalizeEmail(email);
  return normalized !== null && normalized === normalizeEmail(configuredAdminEmail);
}

export function isConfiguredAdmin(
  identifier: { githubHandle?: unknown; email?: unknown },
  configuredHandles = process.env.ADMIN_GITHUB_HANDLES,
  configuredEmail = process.env.ADMIN_EMAIL ?? PRIMARY_ADMIN_EMAIL,
): boolean {
  if (identifier.githubHandle && isConfiguredAdminGitHubHandle(identifier.githubHandle, configuredHandles)) {
    return true;
  }
  if (identifier.email && isConfiguredAdminEmail(identifier.email, configuredEmail)) {
    return true;
  }
  return false;
}
