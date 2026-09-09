import { Client } from "pg";

export interface DatabaseProbeResult {
  ok: boolean;
  latencyMs?: number;
  detail?: string;
  error?: string;
}

export type SupportedDatabaseSlug = "postgresql" | "supabase" | "neon" | "planetscale";

/**
 * Sanitizes an error message by stripping sensitive credentials, usernames, passwords,
 * and host details, and maps known error codes to clear, actionable guidance.
 */
export function sanitizeDatabaseError(err: unknown, timeoutMs: number = 5000): string {
  if (!err) return "Database connection test failed due to an unknown error.";

  const anyErr = err as Record<string, unknown>;
  const code = typeof anyErr.code === "string" ? anyErr.code : "";
  const rawMsg = err instanceof Error ? err.message : String(err);

  // Specific Postgres Error Codes (SQLSTATE)
  if (code === "28P01" || code === "28000" || rawMsg.includes("password authentication failed")) {
    return "Authentication failed: invalid username or password. Please verify your database credentials.";
  }

  if (code === "3D000" || (rawMsg.includes("database") && rawMsg.includes("does not exist"))) {
    return "Target database does not exist on the server. Please verify the database name in your connection string.";
  }

  if (code === "42501" || rawMsg.includes("permission denied")) {
    return "Insufficient privileges: the connected database user cannot execute basic verification queries (SELECT 1).";
  }

  if (code === "ECONNREFUSED") {
    return "Connection refused: database host is not listening on the specified port. Check hostname and port.";
  }

  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return "Host unreachable: DNS lookup failed for database hostname. Check for typos in your host address.";
  }

  if (code === "ETIMEDOUT" || rawMsg.includes("timeout") || rawMsg.includes("timed out")) {
    return `Connection timed out after ${timeoutMs}ms: database host is unreachable, cold-starting, or blocked by a firewall/security group.`;
  }

  // SSL / Certificate Errors
  if (
    rawMsg.includes("SSL") ||
    rawMsg.includes("certificate") ||
    rawMsg.includes("pg_hba.conf") ||
    code === "CERT_HAS_EXPIRED" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT"
  ) {
    return "SSL connection error: the database requires SSL or certificate verification failed. Ensure '?sslmode=require' is configured.";
  }

  // MySQL / PlanetScale specific error numbers
  if (anyErr.errno === 1045 || code === "ER_ACCESS_DENIED_ERROR") {
    return "Authentication failed: invalid credentials for database user.";
  }
  if (anyErr.errno === 1049 || code === "ER_BAD_DB_ERROR") {
    return "Target database does not exist on the server.";
  }

  // Generic fallback: strip any credential patterns like username:password@ from string
  const sanitized = rawMsg
    .replace(/(?:postgres(?:ql)?|mysql):\/\/[^@]+@/gi, "[credentials]@")
    .replace(/(?:password|token|secret)=[^&\s]+/gi, "$1=[REDACTED]");

  return `Database connectivity probe failed: ${sanitized}`;
}

/**
 * Determines SSL configuration safely for cloud and local Postgres instances.
 */
function resolvePostgresSslConfig(slug: SupportedDatabaseSlug, uri: string) {
  try {
    const parsed = new URL(uri);
    const sslmode = parsed.searchParams.get("sslmode");

    if (sslmode === "disable") {
      return false;
    }

    if (sslmode === "require" || sslmode === "no-verify" || sslmode === "verify-full") {
      return { rejectUnauthorized: false };
    }

    // Cloud providers always require SSL
    if (
      slug === "supabase" ||
      slug === "neon" ||
      parsed.hostname.endsWith(".supabase.co") ||
      parsed.hostname.endsWith(".neon.tech")
    ) {
      return { rejectUnauthorized: false };
    }

    // Localhost connections without explicit ssl query should not enforce SSL
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return false;
    }

    // Default to encrypted SSL with non-strict verification for remote databases
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

/**
 * Performs a live TCP connectivity probe with a bounded timeout (defaults to 5000ms
 * to accommodate serverless cold starts and cross-region network latency, configurable down to 2000ms).
 * Executes SELECT 1 and guarantees immediate connection teardown.
 */
export async function probeDatabaseConnection(
  slug: SupportedDatabaseSlug,
  connectionString: string,
  timeoutMs: number = 5000
): Promise<DatabaseProbeResult> {
  const isPostgres =
    connectionString.startsWith("postgres://") ||
    connectionString.startsWith("postgresql://");

  const isMysql =
    connectionString.startsWith("mysql://") ||
    connectionString.startsWith("mysqlx://");

  if (!isPostgres && !isMysql) {
    return {
      ok: false,
      error: "Invalid connection string scheme. Expected postgresql:// or mysql:// format.",
    };
  }

  const startTime = Date.now();

  // Strict timeout promise
  let timeoutHandle: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error(`Connection timed out after ${timeoutMs}ms: database host unreachable or firewall blocking connection.`));
    }, timeoutMs);
    if (timeoutHandle.unref) timeoutHandle.unref();
  });

  if (slug === "planetscale" && isMysql) {
    // Dynamic import of mysql2/promise for PlanetScale MySQL
    try {
      const mysql = await import("mysql2/promise");
      const connection = await Promise.race([
        mysql.createConnection({
          uri: connectionString,
          connectTimeout: timeoutMs,
          ssl: { rejectUnauthorized: true },
        }),
        timeoutPromise,
      ]);

      try {
        await Promise.race([connection.query("SELECT 1"), timeoutPromise]);
        const latencyMs = Date.now() - startTime;
        return {
          ok: true,
          latencyMs,
          detail: `Connected to PlanetScale (${latencyMs}ms, verified SELECT 1)`,
        };
      } finally {
        await connection.end().catch(() => {});
      }
    } catch (err) {
      return {
        ok: false,
        error: sanitizeDatabaseError(err, timeoutMs),
      };
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  }

  // PostgreSQL / Supabase / Neon / Postgres-compatible PlanetScale
  const sslConfig = resolvePostgresSslConfig(slug, connectionString);
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: timeoutMs,
    statement_timeout: timeoutMs,
    query_timeout: timeoutMs,
    ssl: sslConfig,
  });

  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.query("SELECT 1");
      })(),
      timeoutPromise,
    ]);

    const latencyMs = Date.now() - startTime;
    return {
      ok: true,
      latencyMs,
      detail: `Connected successfully to ${slug} (${latencyMs}ms, verified SELECT 1)`,
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeDatabaseError(err, timeoutMs),
    };
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    await client.end().catch(() => {});
  }
}
