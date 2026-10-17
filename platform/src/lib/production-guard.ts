/**
 * Production Host Guard
 * 
 * Prevents accidentally hitting production database from development or test environments.
 * This guard runs at module initialization time, before any database connections are made.
 * 
 * Rationale: The production Neon database free tier was exhausted by development traffic.
 * This ensures local development MUST use the Docker Postgres instance.
 */

const PRODUCTION_HOSTS = [
  'ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech',
  'ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech',
];

const SAFE_ENVIRONMENTS = new Set(['production', 'preview']);

export function guardProductionDatabase(): void {
  const env = process.env.NODE_ENV || 'development';
  
  // Only enforce in development and test
  if (SAFE_ENVIRONMENTS.has(env)) {
    return;
  }

  const databaseUrl = process.env.DATABASE_URL || '';
  
  // Check if any production host is in the connection string
  const pointsAtProduction = PRODUCTION_HOSTS.some(host => 
    databaseUrl.includes(host)
  );

  if (pointsAtProduction) {
    const message = [
      '',
      '🚨 PRODUCTION DATABASE GUARD 🚨',
      '',
      `Environment: ${env}`,
      'DATABASE_URL points at production Neon database.',
      '',
      'This is not allowed. Development and test MUST use local Docker Postgres.',
      '',
      'To fix:',
      '  1. Copy platform/.env.local.example to platform/.env.local',
      '  2. Update DATABASE_URL to: postgresql://skillos:skillos_dev_password@localhost:5433/skillos_dev',
      '  3. Start local database: make db-up',
      '  4. Run migrations: make db-migrate',
      '  5. Seed data: make db-seed',
      '',
      'See PROJECT_RULES.md for the full workflow.',
      ''
    ].join('\n');

    console.error(message);
    process.exit(1);
  }
}

// Run the guard immediately when this module is imported
guardProductionDatabase();
