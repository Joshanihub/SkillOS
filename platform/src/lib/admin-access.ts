/**
 * GitHub logins are the only bootstrap path for platform administration.
 * The allowlist is deliberately case-insensitive because GitHub handles are.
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
