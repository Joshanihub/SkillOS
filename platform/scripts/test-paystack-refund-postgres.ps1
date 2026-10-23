<#
.SYNOPSIS
Compatibility entry point for the billing PostgreSQL integration suite.

.DESCRIPTION
The original refund-test command now runs both refund and Stripe invoice
reconciliation against the same disposable PostgreSQL database.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
& "$PSScriptRoot/test-billing-postgres.ps1"
exit $LASTEXITCODE
