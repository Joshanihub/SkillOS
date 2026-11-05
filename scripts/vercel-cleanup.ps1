param (
    [Parameter(Mandatory=$false)]
    [string]$Token = $env:SkillOS_VERCEL_TOKEN
)

if (-not $Token) {
    # Check if defined in platform/.env.local
    if (Test-Path "c:\Dev\SkillOS\platform\.env.local") {
        $envMatch = Select-String -Path "c:\Dev\SkillOS\platform\.env.local" -Pattern '^SkillOS_VERCEL_TOKEN="?([^"]+)"?'
        if ($envMatch) {
            $Token = $envMatch.Matches[0].Groups[1].Value
        }
    }
}

if (-not $Token) {
    Write-Error "No Vercel Token found. Please provide -Token <token> or set SkillOS_VERCEL_TOKEN in platform\.env.local"
    exit 1
}

$headers = @{
    "Authorization" = "Bearer $Token"
    "Content-Type"  = "application/json"
}

Write-Host "Connecting to Vercel API..." -ForegroundColor Cyan

# 1. Fetch deployments
try {
    $response = Invoke-RestMethod -Uri "https://api.vercel.com/v6/deployments?limit=100" -Headers $headers -Method Get
} catch {
    Write-Error "Failed to fetch deployments: $($_.Exception.Message)"
    if ($_.ErrorDetails) {
        Write-Error $_.ErrorDetails.Message
    }
    exit 1
}

$deployments = $response.deployments
if (-not $deployments) {
    Write-Host "No deployments returned." -ForegroundColor Yellow
    exit 0
}

Write-Host "Total deployments found: $($deployments.Count)" -ForegroundColor Green

# 2. Filter for Preview deployments only (keep production safe)
$previews = $deployments | Where-Object { $_.target -ne "production" }
Write-Host "Preview deployments eligible for deletion: $($previews.Count)" -ForegroundColor Yellow

if ($previews.Count -eq 0) {
    Write-Host "No preview deployments to clean up. Production deployment is intact." -ForegroundColor Green
    exit 0
}

$deletedCount = 0
$failedCount = 0

foreach ($dep in $previews) {
    $depId = $dep.uid
    $depUrl = $dep.url
    $created = [DateTimeOffset]::FromUnixTimeMilliseconds($dep.created).DateTime.ToString("yyyy-MM-dd HH:mm")
    
    Write-Host "Deleting preview: $depId ($depUrl, created $created)..." -NoNewline
    try {
        $delRes = Invoke-RestMethod -Uri "https://api.vercel.com/v13/deployments/$depId" -Headers $headers -Method Delete
        Write-Host " [DELETED]" -ForegroundColor Green
        $deletedCount++
    } catch {
        Write-Host " [FAILED: $($_.Exception.Message)]" -ForegroundColor Red
        $failedCount++
    }
}

$statusColor = if ($failedCount -gt 0) { "Red" } else { "Green" }
Write-Host "`nCleanup Complete!" -ForegroundColor Cyan
Write-Host "Deleted previews: $deletedCount" -ForegroundColor Green
Write-Host "Failed: $failedCount" -ForegroundColor $statusColor
