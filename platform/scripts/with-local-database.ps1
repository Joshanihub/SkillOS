<##
.SYNOPSIS
Runs one child command with both Prisma connection URLs pinned to local Docker Postgres.

.DESCRIPTION
Uses the Postgres 18 service in the repository-root compose file. Does not start,
seed, reset, or otherwise change the database. Selects from a small set of
repository-owned commands rather than evaluating a caller-provided command.
The URLs are scoped to the child process and never written to an environment file.

.PARAMETER Task
The repository-owned command to run: dev, build, migrate, seed, sync-registry, test-all, test-mcp, or verify.
##>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet("dev", "build", "migrate", "seed", "sync-registry", "test-all", "test-mcp", "verify")]
  [string]$Task
)

$localDatabaseUrl = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev"
$localHost = ([uri]$localDatabaseUrl).Host
if ($localHost -notin @("127.0.0.1", "localhost")) {
  throw "Refusing to run: the local database URL must use loopback."
}

$env:DATABASE_URL = $localDatabaseUrl
$env:DIRECT_URL = $localDatabaseUrl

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
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test $testFiles
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node.exe --import tsx --import ./scripts/register-server-only-test.cjs src/__tests__/sdk.test.ts
  }
  "test-mcp" { node.exe --import tsx --import ./scripts/register-server-only-test.cjs src/__tests__/sdk.test.ts }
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
