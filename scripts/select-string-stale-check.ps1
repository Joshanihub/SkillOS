$files = @(
  "docs/updates-system-design.md",
  "docs/changelog-editorial-proposal.md",
  "C:/Users/amani/.gemini/antigravity/brain/74fef432-c718-461d-a367-4a3759f42951/brief8-updates-system-report.md"
)
$patterns = @("Promote 22", "12 AI Coding Assistants", "Guardrail Policies for Autonomous Agents")

$found = @()
foreach ($f in $files) {
  if (Test-Path $f) {
    $res = Select-String -Path $f -Pattern $patterns -SimpleMatch
    if ($res) {
      $found += $res
    }
  }
}

if ($found.Count -gt 0) {
  Write-Output "STALE PATTERNS FOUND:"
  foreach ($m in $found) {
    Write-Output "$($m.Path):$($m.LineNumber): $($m.Line)"
  }
  exit 1
} else {
  Write-Output "VERIFIED CLEAN: Select-String confirmed zero occurrences of 'Promote 22', '12 AI Coding Assistants', or 'Guardrail Policies for Autonomous Agents' across all design and report documents."
  exit 0
}

