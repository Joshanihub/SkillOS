$env:DATABASE_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev"
$env:DIRECT_URL = "postgresql://skillos:skillos_dev_password@127.0.0.1:5434/skillos_dev"
$env:FEATURE_UPDATES_V2 = "false"
$env:AUTH_SECRET = "dev-secret-for-testing-1234567890123456"
$env:NEXTAUTH_SECRET = "dev-secret-for-testing-1234567890123456"
$env:NEXTAUTH_URL = "http://localhost:3000"
$env:AUTH_TRUST_HOST = "true"
Set-Location "c:\Dev\SkillOS\platform"
npx.cmd next dev -p 3000

