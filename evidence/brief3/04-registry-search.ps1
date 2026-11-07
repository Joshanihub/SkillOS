$outFile = "evidence/brief3/04-registry-search-and-validation-lines.txt"

& {
    Write-Output "=== TIMESTAMP: $(Get-Date -Format 'yyyy-MM-ddTHH:mm:ssZ') ==="
    Write-Output ""
    Write-Output "--- 1. SEARCH REGISTRY FOR 'Mwangangi' ---"
    $mwangangi = Get-ChildItem -Path registry -Recurse -File | Select-String -Pattern "Mwangangi"
    if ($mwangangi) {
        foreach ($m in $mwangangi) {
            Write-Output "$($m.Path):$($m.LineNumber): $($m.Line.Trim())"
        }
    } else {
        Write-Output "MATCHES_FOUND: 0 (No occurrence of 'Mwangangi' under registry/)"
    }

    Write-Output ""
    Write-Output "--- 2. SEARCH REGISTRY FOR '45 applied' ---"
    $applied = Get-ChildItem -Path registry -Recurse -File | Select-String -Pattern "45 applied"
    if ($applied) {
        foreach ($a in $applied) {
            Write-Output "$($a.Path):$($a.LineNumber): $($a.Line.Trim())"
        }
    } else {
        Write-Output "MATCHES_FOUND: 0 (No occurrence of '45 applied' under registry/)"
    }

    Write-Output ""
    Write-Output "--- 3. VALIDATED_BY AND MODEL_TESTED IN 5 SKILLS ---"
    $skills = @(
        "registry/tier-0/hallucination-guard-v1.0.0.md",
        "registry/tier-0/software-architect-v1.0.4.md",
        "registry/tier-0/codebase-audit-before-build-v1.0.0.md",
        "registry/tier-0/security-principles-v1.0.0.md",
        "registry/tier-0/systems-thinking-v1.0.0.md"
    )

    foreach ($s in $skills) {
        Write-Output ">>> FILE: $s"
        $matchedLines = Select-String -Path $s -Pattern "validated_by|model_tested|model_used|validation_date|last_validated"
        if ($matchedLines) {
            $matchedLines | ForEach-Object { "$($_.LineNumber): $($_.Line.Trim())" }
        } else {
            Write-Output "NO_MATCH"
        }
        Write-Output ""
    }
} | Tee-Object -FilePath $outFile
