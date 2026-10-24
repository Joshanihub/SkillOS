<##
.SYNOPSIS
Runs activation endpoint tests against an isolated, disposable local PostgreSQL database.

.DESCRIPTION
Creates a uniquely named database inside the local SkillOS Docker Postgres,
applies the checked-in migrations, runs real endpoint and quota checks, then
drops only the database created by this script. It refuses non-loopback URLs.
##>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$containerName = "skillos-dev-db"
$databaseName = "skillos_mcp_gate_$(([guid]::NewGuid().ToString('N')).Substring(0, 16))"
$databaseUrl = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/$databaseName"
$resultCode = 1
$databaseCreated = $false

if (([uri]$databaseUrl).Host -notin @("127.0.0.1", "localhost") -or $databaseName -notmatch "^skillos_mcp_gate_[a-f0-9]{16}$") {
  throw "Refusing to run MCP activation tests: disposable database target failed validation."
}

try {
  $null = & docker exec $containerName createdb -U skillos $databaseName 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Could not create the isolated PostgreSQL test database. Ensure the local SkillOS Docker database is running."
  }
  $databaseCreated = $true

  $env:DATABASE_URL = $databaseUrl
  $env:DIRECT_URL = $databaseUrl
  $env:SKILLOS_ACTIVATION_GATE_DATABASE_TEST = "1"

  npx.cmd prisma migrate deploy
  if ($LASTEXITCODE -ne 0) {
    throw "Could not migrate the isolated PostgreSQL test database."
  }

  node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test src/app/api/mcp/activation-gate.database.integration.test.ts
  $resultCode = $LASTEXITCODE
} catch {
  Write-Error $_
  $resultCode = 1
} finally {
  Remove-Item Env:SKILLOS_ACTIVATION_GATE_DATABASE_TEST -ErrorAction SilentlyContinue
  if ($databaseCreated) {
    $null = & docker exec $containerName dropdb -U skillos --if-exists --force $databaseName 2>&1
    if ($LASTEXITCODE -ne 0 -and $resultCode -eq 0) {
      Write-Error "The MCP activation test database could not be removed."
      $resultCode = 1
    }
  }
}

exit $resultCode
