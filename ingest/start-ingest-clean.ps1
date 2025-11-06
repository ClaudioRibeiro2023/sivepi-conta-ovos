# Script to start ingestion in new window
# Keeps window open for monitoring

Write-Host ""
Write-Host "STARTING INGEST - Conta Ovos API" -ForegroundColor Cyan
Write-Host "=================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Folder: $(Get-Location)" -ForegroundColor Gray
Write-Host "Start: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Set environment variables for TLS bypass and optional filters
$env:NODE_TLS_REJECT_UNAUTHORIZED = '0'
$env:INSECURE_TLS = '1'

# Run ingestion
npm run start

Write-Host ""
Write-Host "========================================" -ForegroundColor Gray
Write-Host "Ingest finished" -ForegroundColor Yellow
Write-Host "End: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""
Write-Host "Press any key to close..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')
