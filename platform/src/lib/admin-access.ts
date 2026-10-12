/**
 * Platform administration bootstrap path.
 * Supports configured GitHub handles (ADMIN_GITHUB_HANDLES) and configured admin emails (ADMIN_EMAILS).
 * Both allowlists are deliberately case-insensitive.
 */
export function normalizeGitHubHandle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/.test(normalized) ? normalized : null;
}

export function configuredAdminGitHubHandles(configuredHandles: string | undefined): Set<string> {
  return new Set(
    (configuredHandles ?? "")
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

export function configuredAdminEmails(configuredEmails: string | undefined): Set<string> {
  return new Set(
    (configuredEmails ?? "")
      .split(",")
      .map(normalizeEmail)
      .filter((email): email is string => email !== null),
  );
}

export function isConfiguredAdminEmail(
  email: unknown,
  configuredEmails = process.env.ADMIN_EMAILS,
): boolean {
  const normalizedEmail = normalizeEmail(email);
  return normalizedEmail !== null && configuredAdminEmails(configuredEmails).has(normalizedEmail);
}

export function isConfiguredAdmin(
  identifier: { githubHandle?: unknown; email?: unknown },
  configuredHandles = process.env.ADMIN_GITHUB_HANDLES,
  configuredEmails = process.env.ADMIN_EMAILS,
): boolean {
  if (identifier.githubHandle && isConfiguredAdminGitHubHandle(identifier.githubHandle, configuredHandles)) {
    return true;
  }
  if (identifier.email && isConfiguredAdminEmail(identifier.email, configuredEmails)) {
    return true;
  }
  return false;
}
