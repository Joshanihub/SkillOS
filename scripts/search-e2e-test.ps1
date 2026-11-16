Get-ChildItem -Path platform/src -Recurse -File |
  Where-Object { $_.FullName -notmatch '\.test\.(ts|tsx)$' } |
  Select-String -Pattern "e2e-test" |
  Select-Object Path, LineNumber, Line
