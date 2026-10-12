/**
 * Platform administration bootstrap path.
 *
 * Administration is strictly restricted to a sealed allowlist:
 *   1. Primary admin GitHub handle:  joshanihub  (env: ADMIN_GITHUB_HANDLES)
 *   2. Single authoritative email:   joshnn25072002@gmail.com (env: ADMIN_EMAIL)
 *
 * All other logins — including secondary Google/test accounts — receive standard
 * user privileges. Both checks are case-insensitive and fail-closed.
 *
 * ── Decision Revisit: Zero-Deploy Admin Rotation ─────────────────────────────
 *
 * The original design hardcoded the admin email in source so it would survive
 * an accidental env-var omission. The risk of hardcoding is that a code-level
 * change is required to rotate the admin identity.
 *
 * Resolution — sealed fallback with version gate:
 *   - The fallback value (PRIMARY_ADMIN_EMAIL / PRIMARY_ADMIN_HANDLE) is the
 *     bootstrap identity for the initial deployment.
 *   - When ADMIN_CONFIG_VERSION is set to any non-empty string, the fallback is
 *     SUPPRESSED and the live env vars (ADMIN_EMAIL, ADMIN_GITHUB_HANDLES) become
 *     the sole source of truth. This enables zero-deploy rotation via secrets
 *     management (Railway secrets, Vercel env, AWS SSM, etc.).
 *   - If ADMIN_CONFIG_VERSION is unset OR the env vars are empty, the hardcoded
 *     bootstrap values are used — fail-closed, never fail-open.
 *
 * Rotation procedure (no code deploy required):
 *   1. Set ADMIN_EMAIL=<new-email> in your secrets manager.
 *   2. Set ADMIN_GITHUB_HANDLES=<new-handle> (comma-separated for multiple).
 *   3. Set ADMIN_CONFIG_VERSION=<timestamp or semver> to activate the override.
 *   4. Redeploy the env vars (Railway / Vercel picks this up without a code push).
 *   5. Verify the new admin can log in; revoke old credentials.
 *
 * Security invariant: ADMIN_CONFIG_VERSION must never be set to a non-empty value
 * without ADMIN_EMAIL and ADMIN_GITHUB_HANDLES also being set — doing so would
 * suppress the bootstrap fallback and leave no admin identity configured.
 * The configuredAdminEmail / configuredAdminGitHubHandles functions enforce this.
 */

/** Bootstrap admin email — used only when ADMIN_CONFIG_VERSION is not set */
export const PRIMARY_ADMIN_EMAIL = "joshnn25072002@gmail.com";

/** Bootstrap admin GitHub handle — used only when ADMIN_CONFIG_VERSION is not set */
export const PRIMARY_ADMIN_HANDLE = "joshanihub";

/**
 * Returns true when the admin configuration has been explicitly versioned,
 * meaning live env vars are the sole source of truth (bootstrap fallback suppressed).
 */
export function isAdminConfigVersioned(): boolean {
  return Boolean(process.env.ADMIN_CONFIG_VERSION?.trim());
}

/**
 * Resolves the authoritative admin email.
 *
 * - If ADMIN_CONFIG_VERSION is set → use ADMIN_EMAIL env var exclusively.
 *   Returns null if ADMIN_EMAIL is not configured (fail-closed).
 * - If ADMIN_CONFIG_VERSION is NOT set → fall back to PRIMARY_ADMIN_EMAIL.
 */
export function resolveAdminEmail(): string | null {
  if (isAdminConfigVersioned()) {
    const envEmail = process.env.ADMIN_EMAIL?.trim();
    return envEmail || null; // fail-closed: no fallback once versioned
  }
  return process.env.ADMIN_EMAIL?.trim() || PRIMARY_ADMIN_EMAIL;
}

/**
 * Resolves the authoritative admin GitHub handles as a normalized Set.
 *
 * - If ADMIN_CONFIG_VERSION is set → use ADMIN_GITHUB_HANDLES env var exclusively.
 *   Returns empty set if not configured (fail-closed).
 * - If ADMIN_CONFIG_VERSION is NOT set → fall back to PRIMARY_ADMIN_HANDLE.
 */
export function resolveAdminGitHubHandles(): Set<string> {
  let raw: string;
  if (isAdminConfigVersioned()) {
    raw = process.env.ADMIN_GITHUB_HANDLES?.trim() || ""; // fail-closed: no fallback once versioned
  } else {
    raw = process.env.ADMIN_GITHUB_HANDLES?.trim() || PRIMARY_ADMIN_HANDLE;
  }

  return new Set(
    raw
      .split(",")
      .map(normalizeGitHubHandle)
      .filter((handle): handle is string => handle !== null),
  );
}

// ── Normalizers ──────────────────────────────────────────────────────────────

export function normalizeGitHubHandle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/.test(normalized) ? normalized : null;
}

export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

// ── Predicate helpers (backwards-compatible signatures) ──────────────────────

/**
 * Returns the Set of configured admin GitHub handles.
 * @deprecated Use resolveAdminGitHubHandles() for new code.
 */
export function configuredAdminGitHubHandles(
  configuredHandles?: string,
): Set<string> {
  if (configuredHandles !== undefined) {
    // Caller passed an explicit override — use it directly (test/injection path)
    return new Set(
      configuredHandles
        .split(",")
        .map(normalizeGitHubHandle)
        .filter((h): h is string => h !== null),
    );
  }
  return resolveAdminGitHubHandles();
}

export function isConfiguredAdminGitHubHandle(
  githubHandle: unknown,
  configuredHandles?: string,
): boolean {
  const normalized = normalizeGitHubHandle(githubHandle);
  if (!normalized) return false;
  return configuredAdminGitHubHandles(configuredHandles).has(normalized);
}

export function isConfiguredAdminEmail(
  email: unknown,
  configuredAdminEmail?: string,
): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  const target = configuredAdminEmail !== undefined
    ? normalizeEmail(configuredAdminEmail)
    : normalizeEmail(resolveAdminEmail());
  return target !== null && normalized === target;
}

/**
 * Returns true if the identifier matches the configured admin allowlist.
 *
 * Checks both email and GitHub handle. Either match grants admin.
 * Fail-closed: returns false on missing/invalid input.
 */
export function isConfiguredAdmin(
  identifier: { githubHandle?: unknown; email?: unknown },
  configuredHandles?: string,
  configuredEmail?: string,
): boolean {
  if (
    identifier.githubHandle &&
    isConfiguredAdminGitHubHandle(identifier.githubHandle, configuredHandles)
  ) {
    return true;
  }
  if (
    identifier.email &&
    isConfiguredAdminEmail(identifier.email, configuredEmail)
  ) {
    return true;
  }
  return false;
}
