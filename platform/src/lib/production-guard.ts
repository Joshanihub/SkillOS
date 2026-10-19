/**
 * Production Host Guard
 * 
 * Prevents accidentally hitting production database from development or test environments.
 * This guard runs at module initialization time, before any database connections are made.
 * 
 * Rationale: The production Neon database free tier was exhausted by development traffic.
 * This ensures local development MUST use the Docker Postgres instance.
 */

const SAFE_ENVIRONMENTS = new Set(['production', 'preview']);

/** Returns true for any Neon hostname, including branches and pooler hosts. */
export function isNeonDatabaseUrl(databaseUrl: string): boolean {
  if (!databaseUrl) return false;

  try {
    const hostname = new URL(databaseUrl).hostname.toLowerCase();
    return hostname === 'neon.tech' || hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

/** Returns the startup error when a non-production process points at Neon. */
export function getProductionDatabaseGuardError(
  environment: string,
  databaseUrl: string,
  directUrl = '',
): string | null {
  if (
    SAFE_ENVIRONMENTS.has(environment) ||
    (!isNeonDatabaseUrl(databaseUrl) && !isNeonDatabaseUrl(directUrl))
  ) {
    return null;
  }

  return [
    '',
    '🚨 PRODUCTION DATABASE GUARD 🚨',
    '',
    `Environment: ${environment}`,
    'DATABASE_URL or DIRECT_URL points at a Neon database.',
    '',
    'Development and test processes must use the local Docker Postgres database.',
    '',
    'To fix:',
    '  1. Copy platform/.env.local.example to platform/.env.local',
    '  2. Set DATABASE_URL and DIRECT_URL to the local Docker Postgres URL',
    '  3. Start local database: make db-up',
    '  4. Run migrations: make db-migrate',
    '  5. Seed data: make db-seed',
    '',
    'See PROJECT_RULES.md for the full workflow.',
    '',
  ].join('\n');
}

export function guardProductionDatabase(): void {
  const env = process.env.NODE_ENV || 'development';
  const databaseUrl = process.env.DATABASE_URL || '';
  const directUrl = process.env.DIRECT_URL || '';
  const guardError = getProductionDatabaseGuardError(env, databaseUrl, directUrl);

  if (guardError) {
    console.error(guardError);
    process.exit(1);
  }
}

// Run the guard immediately when this module is imported
guardProductionDatabase();
