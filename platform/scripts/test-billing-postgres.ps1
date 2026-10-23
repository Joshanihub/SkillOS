<#
.SYNOPSIS
Runs billing reconciliation integration tests on disposable PostgreSQL.

.DESCRIPTION
Starts a loopback-only PostgreSQL container with no volume, applies the current
Prisma migrations, runs the Paystack refund and Stripe invoice persistence tests,
then removes the container. It never targets the configured development or
production database.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$databaseName = "skillos_billing_test"
$databaseUser = "skillos_billing_test"
$databasePassword = "billing_test_only"
$postgresImage = "postgres@sha256:77f585114c32fbca283dc835b0596f4e52b51b4c6662d7810b2f4084f60a1873"
$postgresContainerPort = 5432
$containerName = "skillos-billing-test-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$containerStarted = $false
$previousDatabaseUrl = $env:DATABASE_URL
$previousDirectUrl = $env:DIRECT_URL
$previousRefundIntegrationFlag = $env:SKILLOS_RUN_REFUND_POSTGRES_INTEGRATION
$previousStripeInvoiceIntegrationFlag = $env:SKILLOS_RUN_STRIPE_INVOICE_POSTGRES_INTEGRATION

function Restore-ProcessEnvironment {
  if ($null -eq $previousDatabaseUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue }
  else { $env:DATABASE_URL = $previousDatabaseUrl }
  if ($null -eq $previousDirectUrl) { Remove-Item Env:DIRECT_URL -ErrorAction SilentlyContinue }
  else { $env:DIRECT_URL = $previousDirectUrl }
  if ($null -eq $previousRefundIntegrationFlag) { Remove-Item Env:SKILLOS_RUN_REFUND_POSTGRES_INTEGRATION -ErrorAction SilentlyContinue }
  else { $env:SKILLOS_RUN_REFUND_POSTGRES_INTEGRATION = $previousRefundIntegrationFlag }
  if ($null -eq $previousStripeInvoiceIntegrationFlag) { Remove-Item Env:SKILLOS_RUN_STRIPE_INVOICE_POSTGRES_INTEGRATION -ErrorAction SilentlyContinue }
  else { $env:SKILLOS_RUN_STRIPE_INVOICE_POSTGRES_INTEGRATION = $previousStripeInvoiceIntegrationFlag }
}

try {
  docker run --detach --rm --name $containerName `
    --env "POSTGRES_DB=$databaseName" `
    --env "POSTGRES_USER=$databaseUser" `
    --env "POSTGRES_PASSWORD=$databasePassword" `
    --publish "127.0.0.1::$postgresContainerPort" `
    $postgresImage | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Could not start disposable PostgreSQL for billing integration tests." }
  $containerStarted = $true

  $inspectTemplate = '{{range .NetworkSettings.Ports}}{{(index . 0).HostPort}}{{end}}'
  $hostPort = $null
  for ($attempt = 1; $attempt -le 30; $attempt += 1) {
    $publishedPort = docker inspect --format $inspectTemplate $containerName 2>$null
    if ($LASTEXITCODE -eq 0 -and $publishedPort -match '^\d+$') {
      docker exec $containerName pg_isready -U $databaseUser -d $databaseName *> $null
      if ($LASTEXITCODE -eq 0) {
        $hostPort = $publishedPort
        break
      }
    }
    Start-Sleep -Seconds 2
  }
  if (-not $hostPort) { throw "Disposable PostgreSQL did not become ready within 60 seconds." }

  $env:DATABASE_URL = "postgresql://${databaseUser}:${databasePassword}@127.0.0.1:${hostPort}/${databaseName}?schema=public"
  $env:DIRECT_URL = $env:DATABASE_URL
  $env:SKILLOS_RUN_REFUND_POSTGRES_INTEGRATION = "1"
  $env:SKILLOS_RUN_STRIPE_INVOICE_POSTGRES_INTEGRATION = "1"

  npx.cmd prisma generate
  if ($LASTEXITCODE -ne 0) { throw "Prisma Client generation failed for billing integration tests." }
  npx.cmd prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw "Prisma migrations failed on disposable billing-test PostgreSQL." }
  node.exe --import tsx --import ./scripts/register-server-only-test.cjs --test `
    src/lib/paystack-refund-postgres.integration.test.ts `
    src/lib/stripe-invoice-postgres.integration.test.ts
  if ($LASTEXITCODE -ne 0) { throw "Billing PostgreSQL integration tests failed." }
}
finally {
  Restore-ProcessEnvironment
  if ($containerStarted) {
    docker stop $containerName | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Error "Could not stop disposable billing-test PostgreSQL container $containerName." }
  }
}
