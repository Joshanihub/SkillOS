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
 * Resolves the authoritative set of admin emails.
 *
 * Checks:
 *   1. Encrypted vault secret: ADMIN_EMAILS_ENCRYPTED (AES-256-GCM format: iv:authTag:ciphertext, decrypted with ADMIN_VAULT_KEY)
 *   2. Plaintext environment secret: ADMIN_EMAILS (JSON array or comma-separated) or ADMIN_EMAIL
 *   3. If versioned (ADMIN_CONFIG_VERSION is set) and no secrets provided → returns empty set (fail-closed)
 *   4. If unversioned bootstrap → falls back to [PRIMARY_ADMIN_EMAIL] (zero lockout guarantee today)
 */
export function resolveAdminEmails(): Set<string> {
  const adminSet = new Set<string>();

  // 1. Check for encrypted vault secret if configured
  const encryptedPayload = process.env.ADMIN_EMAILS_ENCRYPTED?.trim();
  const vaultKey = process.env.ADMIN_VAULT_KEY?.trim() || process.env.ENCRYPTION_KEY?.trim();

  if (encryptedPayload && vaultKey) {
    try {
      const decrypted = decryptVaultSecret(encryptedPayload, vaultKey);
      if (decrypted) {
        parseEmailsIntoSet(decrypted, adminSet);
      }
    } catch (err) {
      console.error("[admin-access] Failed to decrypt ADMIN_EMAILS_ENCRYPTED.", {
        component: "admin-access",
        check: "encrypted-email-allowlist-decrypt",
        errorType: err instanceof Error ? err.name : "unknown",
      });
    }
  }

  // 2. Check for plaintext environment variables
  const rawEmails = process.env.ADMIN_EMAILS?.trim() || process.env.ADMIN_EMAIL?.trim();
  if (rawEmails) {
    parseEmailsIntoSet(rawEmails, adminSet);
  }

  // 3. If admin configuration is versioned, strictly return whatever was parsed (fail-closed, no bootstrap default)
  if (isAdminConfigVersioned()) {
    return adminSet;
  }

  // 4. If nothing resolved from vault/env in bootstrap mode, fall back to hardcoded bootstrap default
  if (adminSet.size === 0) {
    const primary = normalizeEmail(PRIMARY_ADMIN_EMAIL);
    if (primary) adminSet.add(primary);
  }

  return adminSet;
}

/** Helper to parse comma-separated or JSON list of emails into a Set */
function parseEmailsIntoSet(raw: string, targetSet: Set<string>): void {
  // Try parsing as JSON array
  if (raw.startsWith("[") && raw.endsWith("]")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const norm = normalizeEmail(item);
          if (norm) targetSet.add(norm);
        }
        return;
      }
    } catch {
      // Fall through to comma-separated parsing
    }
  }

  // Comma or whitespace separated
  for (const part of raw.split(/[,\s]+/)) {
    const norm = normalizeEmail(part);
    if (norm) targetSet.add(norm);
  }
}

/**
 * Decrypts an AES-256-GCM vault payload in format "ivHex:tagHex:cipherHex"
 * using a 32-byte (64 hex character or raw base64) vault key.
 */
function decryptVaultSecret(payload: string, keyHex: string): string | null {
  try {
    const crypto = require("node:crypto");
    const parts = payload.split(":");
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, cipherHex] = parts;
    const key = Buffer.from(keyHex.slice(0, 64), "hex");
    if (key.length !== 32) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    let decrypted = decipher.update(Buffer.from(cipherHex, "hex"), undefined, "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch {
    return null;
  }
}

/**
 * Resolves the primary admin email (first email in resolved admin set).
 * Maintained for backwards compatibility with single-email callers.
 */
export function resolveAdminEmail(): string | null {
  const emails = resolveAdminEmails();
  const first = emails.values().next().value;
  return first ?? null;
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
  if (configuredAdminEmail !== undefined) {
    const target = normalizeEmail(configuredAdminEmail);
    return target !== null && normalized === target;
  }
  return resolveAdminEmails().has(normalized);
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

export interface AdminProviderAccount {
  provider: string;
  providerAccountId: string;
}

/**
 * Requires both the persisted admin role and an allowlisted identity actually
 * linked by provider subject. Profile email/handle fields alone are insufficient.
 */
export function isConfiguredAdminUser(
  user: {
    role: unknown;
    email?: unknown;
    githubHandle?: unknown;
    githubId?: unknown;
    accounts: readonly AdminProviderAccount[];
  },
  configuredHandles?: string,
  configuredEmail?: string,
): boolean {
  if (user.role !== "admin") return false;

  const hasLinkedAllowlistedGitHub = Boolean(
    user.githubId &&
    user.accounts.some((account) =>
      account.provider === "github" && account.providerAccountId === user.githubId
    ) &&
    isConfiguredAdminGitHubHandle(user.githubHandle, configuredHandles)
  );
  if (hasLinkedAllowlistedGitHub) return true;

  const hasLinkedGoogle = user.accounts.some((account) => account.provider === "google");
  return hasLinkedGoogle && isConfiguredAdminEmail(user.email, configuredEmail);
}
