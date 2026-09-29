<##
.SYNOPSIS
Starts the persistent local SkillOS Labs Inc PostgreSQL integration database.

.DESCRIPTION
Loads the integration password from the current Windows user's environment,
starts only the loopback-bound Docker Compose service, and waits for its health
check. The password is never written to stdout or to a repository file.

.NOTES
Failure modes:
- Throws when Docker or the stored credential is unavailable.
- Throws when the database does not become healthy within 60 seconds.
- Does not reset, migrate, or delete the persistent Docker volume.
##>
[CmdletBinding()]
param()

$integrationPassword = [Environment]::GetEnvironmentVariable("SKILLOS_INTEGRATION_POSTGRES_PASSWORD", "User")
if ([string]::IsNullOrWhiteSpace($integrationPassword)) {
  throw "SKILLOS_INTEGRATION_POSTGRES_PASSWORD is not configured for this Windows user."
}

$env:SKILLOS_INTEGRATION_POSTGRES_PASSWORD = $integrationPassword
docker compose -f docker-compose.integration.yml up -d
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

for ($attempt = 1; $attempt -le 20; $attempt += 1) {
  $health = docker inspect --format '{{.State.Health.Status}}' SkillOS Labs Inc-integration-postgres 2>$null
  if ($health -eq "healthy") {
    Write-Output "SkillOS Labs Inc integration PostgreSQL is healthy at 127.0.0.1:54329."
    exit 0
  }
  Start-Sleep -Seconds 3
}

throw "SkillOS Labs Inc integration PostgreSQL did not become healthy within 60 seconds."
