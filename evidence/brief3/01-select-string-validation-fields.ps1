# evidence/brief3/01-select-string-validation-fields.ps1
# Runs Select-String for validation_date, validated_by, model_tested on 5 skill files
# Saves output with timestamp via Tee-Object

$outFile = "evidence/brief3/01-select-string-validation-fields.txt"
Get-Date -Format o | Tee-Object -FilePath $outFile

$files = @(
  "registry/tier-0/hallucination-guard-v1.0.0.md",
  "registry/tier-0/software-architect-v1.0.4.md",
  "registry/tier-0/codebase-audit-before-build-v1.0.0.md",
  "registry/tier-0/security-principles-v1.0.0.md",
  "registry/tier-1/backend-specialist-v1.0.0.md"
)

$patterns = @("validation_date", "validated_by", "model_tested", "model_used", "overall_result", "sds_compliance")

foreach ($f in $files) {
  Write-Output "=== $f ===" | Tee-Object -FilePath $outFile -Append
  Select-String -Path $f -Pattern ($patterns -join "|") | Tee-Object -FilePath $outFile -Append
  Write-Output "" | Tee-Object -FilePath $outFile -Append
}

Write-Output "SAVED: $outFile"

