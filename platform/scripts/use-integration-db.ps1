<##
.SYNOPSIS
Runs one command against the persistent local SkillOS Labs Inc integration database.

.DESCRIPTION
Reads SKILLOS_INTEGRATION_DATABASE_URL from the current user's environment,
sets DATABASE_URL only for the child command, and forwards that command's exit
code. It never prints the connection string.

.PARAMETER Command
The executable and arguments to run. Example:
  .\scripts\use-integration-db.ps1 npx.cmd prisma db push

.NOTES
Failure modes:
- Throws when the user-level connection string is unavailable.
- The child command's non-zero exit code is returned unchanged.
- Does not start Docker; start the integration service first.
##>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0, ValueFromRemainingArguments = $true)]
  [string[]]$Command
)

$integrationDatabaseUrl = [Environment]::GetEnvironmentVariable("SKILLOS_INTEGRATION_DATABASE_URL", "User")
if ([string]::IsNullOrWhiteSpace($integrationDatabaseUrl)) {
  throw "SKILLOS_INTEGRATION_DATABASE_URL is not configured for this Windows user."
}

$env:DATABASE_URL = $integrationDatabaseUrl
& $Command[0] $Command[1..($Command.Length - 1)]
exit $LASTEXITCODE
