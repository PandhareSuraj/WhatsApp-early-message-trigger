$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
npm run dev
Write-Host ''
Write-Host 'Monitoring stopped. Press Enter to close.'
[void](Read-Host)
