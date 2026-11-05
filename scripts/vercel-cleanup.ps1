param (
    [Parameter(Mandatory=$false)]
    [string]$Token = $env:SkillOS_VERCEL_TOKEN,

    [Parameter(Mandatory=$false)]
    [int]$KeepLatestProd = 2
)

if (-not $Token) {
    # Check if defined in platform/.env.local or platform/.env
    $paths = @("c:\Dev\SkillOS\platform\.env.local", "c:\Dev\SkillOS\platform\.env")
    foreach ($p in $paths) {
        if (Test-Path $p) {
            $envMatch = Select-String -Path $p -Pattern '^SkillOS_VERCEL_TOKEN="?([^"]+)"?'
            if ($envMatch) {
                $Token = $envMatch.Matches[0].Groups[1].Value
                break
            }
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

$allDeployments = @()
$until = $null

do {
    $url = "https://api.vercel.com/v6/deployments?limit=100"
    if ($until) {
        $url += "&until=$until"
    }

    try {
        $response = Invoke-RestMethod -Uri $url -Headers $headers -Method Get
    } catch {
        Write-Error "Failed to fetch deployments: $($_.Exception.Message)"
        if ($_.ErrorDetails) {
            Write-Error $_.ErrorDetails.Message
        }
        exit 1
    }

    $page = $response.deployments
    if (-not $page -or $page.Count -eq 0) {
        break
    }

    $allDeployments += $page
    $oldestInPage = $page[-1]
    $until = $oldestInPage.created

    # If returned fewer than limit, reached the end
    if ($page.Count -lt 100) {
        break
    }
} while ($allDeployments.Count -lt 300)

Write-Host "Total deployments fetched: $($allDeployments.Count)" -ForegroundColor Green

# 1. Identify production deployments
$prodDeployments = $allDeployments | Where-Object { $_.target -eq "production" } | Sort-Object created -Descending
$previewDeployments = $allDeployments | Where-Object { $_.target -ne "production" }

# 2. Preserve only the newest $KeepLatestProd production deployments
$preservedProd = $prodDeployments | Select-Object -First $KeepLatestProd
$supersededProd = $prodDeployments | Select-Object -Skip $KeepLatestProd

Write-Host "Preserved Production deployments: $($preservedProd.Count)" -ForegroundColor Green
$preservedProd | ForEach-Object {
    $d = [DateTimeOffset]::FromUnixTimeMilliseconds($_.created).DateTime.ToString("yyyy-MM-dd HH:mm")
    Write-Host "  -> Keeping: $($_.uid) ($($_.url)) [Created $d]" -ForegroundColor Gray
}

# 3. Eligible for deletion: All previews + All superseded production deployments
$eligibleForDeletion = @($previewDeployments) + @($supersededProd)
Write-Host "`nDeployments eligible for deletion to reclaim storage: $($eligibleForDeletion.Count)" -ForegroundColor Yellow
Write-Host "  - Old previews: $($previewDeployments.Count)"
Write-Host "  - Superseded production: $($supersededProd.Count)"

if ($eligibleForDeletion.Count -eq 0) {
    Write-Host "No excess deployments found. Account is already optimized." -ForegroundColor Green
    exit 0
}

$deletedCount = 0
$failedCount = 0

foreach ($dep in $eligibleForDeletion) {
    $depId = $dep.uid
    $depUrl = $dep.url
    $target = if ($dep.target) { $dep.target } else { "preview" }
    $created = [DateTimeOffset]::FromUnixTimeMilliseconds($dep.created).DateTime.ToString("yyyy-MM-dd HH:mm")
    
    Write-Host "Pruning $target ($depId, $created)..." -NoNewline
    try {
        $delRes = Invoke-RestMethod -Uri "https://api.vercel.com/v13/deployments/$depId" -Headers $headers -Method Delete
        Write-Host " [DELETED]" -ForegroundColor Green
        $deletedCount++
    } catch {
        Write-Host " [FAILED: $($_.Exception.Message)]" -ForegroundColor Red
        $failedCount++
    }
    # Slight throttle to avoid 429 rate limit
    Start-Sleep -Milliseconds 120
}

$statusColor = if ($failedCount -gt 0) { "Red" } else { "Green" }
Write-Host "`nPruning Complete!" -ForegroundColor Cyan
Write-Host "Total deleted: $deletedCount deployments" -ForegroundColor Green
Write-Host "Failed: $failedCount" -ForegroundColor $statusColor
Write-Host "Active production deployments retained: $($preservedProd.Count)" -ForegroundColor Cyan
