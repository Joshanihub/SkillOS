<##
.SYNOPSIS
Runs one child command with both Prisma connection URLs pinned to local Docker Postgres.

.DESCRIPTION
Uses the loopback Postgres service in the repository-root compose file. The
wrapper does not start, seed, or reset the database; selected child tasks such
as migrate, seed, registry sync, and tests can write to it. Selects from a small
set of repository-owned commands rather than evaluating caller-provided code.
The URLs are scoped to the child process and never written to an environment file.

.PARAMETER Task
The repository-owned command to run: dev, build, migrate, seed, sync-registry, test-all, test-mcp, test-changelog, test-entitlements-quota, test-governance-expansion, test-registry-artifacts, test-workflows, test-health, test-anomaly-sentry, test-contribution-publication, or verify.
##>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet("dev", "build", "migrate", "seed", "sync-registry", "test-all", "test-mcp", "test-changelog", "test-entitlements-quota", "test-governance-expansion", "test-registry-artifacts", "test-workflows", "test-health", "test-anomaly-sentry", "test-contribution-publication", "verify")]
  [string]$Task
)

$localDatabaseUrl = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev"
$localHost = ([uri]$localDatabaseUrl).Host
if ($localHost -notin @("127.0.0.1", "localhost")) {
  throw "Refusing to run: the local database URL must use loopback."
}

if ($Task -eq "dev") {
  $portOpen = $false
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $async = $client.BeginConnect("127.0.0.1", 5434, $null, $null)
    $portOpen = $async.AsyncWaitHandle.WaitOne(250, $false) -and $client.Connected
    $client.Close()
  } catch {
    $portOpen = $false
  }
  if ($portOpen) {
    $env:DATABASE_URL = $localDatabaseUrl
    $env:DIRECT_URL = $localDatabaseUrl
  } else {
    Write-Host "[dev] Local Docker Postgres (127.0.0.1:5434) not running; using .env.local (temp Neon DB if configured, never prod)."
  }
} else {
  $env:DATABASE_URL = $localDatabaseUrl
  $env:DIRECT_URL = $localDatabaseUrl
}

switch ($Task) {
  "dev" { npx.cmd next dev }
  "build" {
    npx.cmd prisma generate
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    npx.cmd next build
  }
  "migrate" { npx.cmd prisma migrate deploy }
  "seed" { npx.cmd prisma db seed }
  "sync-registry" { npx.cmd tsx scripts/sync-registry.ts }
  "test-all" {
    $testFiles = Get-ChildItem -Path src -Recurse -Filter "*.test.ts" |
    Where-Object { $_.FullName -notlike "*\__tests__\sdk.test.ts" } |
    ForEach-Object { $_.FullName }
    # Keep database-backed files serial so the suite does not compete for one
    # local Postgres pool and create transaction-timeout failures unrelated to
    # the behavior under test. Concurrency inside the individual stress tests
    # remains unchanged.
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test-concurrency=1 --test $testFiles
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs src/__tests__/sdk.test.ts
  }
  "test-mcp" {
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test-concurrency=1 --test src/__tests__/sdk.test.ts src/lib/skill-activation-eligibility.test.ts src/app/api/mcp/activation-gate.integration.test.ts src/app/api/mcp/route.streamable.test.ts
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & "$PSScriptRoot\test-mcp-activation-gate-db.ps1"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }
  "test-changelog" { node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/app/api/changelog/feed.xml/route.test.ts src/app/api/changelog/route.test.ts src/app/changelog/ChangelogClient.test.tsx src/lib/changelog-links.test.ts src/lib/changelog-auto.test.ts }
  "test-entitlements-quota" { node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/entitlements-quota.test.ts }
  "test-governance-expansion" { node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/governance-expansion.test.ts }
  "test-registry-artifacts" {
    node.exe scripts/registry-integrity.mjs --check
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe --test scripts/registry-mirror.test.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe scripts/registry-mirror.mjs --check
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/skill-reader.test.ts
  }
  "test-workflows" {
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/workflow-graph.test.ts src/lib/workflow-executor.test.ts src/lib/workflow-designer.test.ts src/lib/workflow-execution.test.ts src/lib/workflow-run-quota.test.ts src/lib/workflow-queue.test.ts src/lib/workflow-mcp-auth.test.ts src/lib/workflow-mcp-client.test.ts src/lib/sdk-workflow-run.test.ts
  }
  "test-health" {
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/app/api/health/route.test.ts src/lib/health-polling.test.ts src/lib/mcp-system-health.test.ts src/lib/mcp-health-probe.test.ts
  }
  "test-anomaly-sentry" {
    $env:SKILLOS_ANOMALY_SENTRY_E2E = "1"
    $env:SKILLOS_ANOMALY_SENTRY_E2E_TARGET = "disposable-local"
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/agent-passport/anomaly-sentry.test.ts src/lib/agent-passport/anomaly-sentry.integration.test.ts
  }
  "test-contribution-publication" {
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/lib/contribution-publication.test.ts
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe --import tsx --test src/lib/resend/contribution-review-templates.test.ts
  }
  "verify" {
    $databaseHost = ([uri]$env:DATABASE_URL).Host
    $directHost = ([uri]$env:DIRECT_URL).Host
    if ($databaseHost -notin @("127.0.0.1", "localhost") -or $directHost -notin @("127.0.0.1", "localhost")) {
      throw "Refusing to run: both Prisma URLs must target loopback."
    }
    Write-Output "Both Prisma URLs target loopback."
  }
}
if ($Task -eq "verify") { exit 0 }
exit $LASTEXITCODE
