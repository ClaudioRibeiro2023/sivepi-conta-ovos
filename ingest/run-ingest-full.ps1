# Run full MG ingestion with TLS bypass
# No filters, all pages

Write-Host ""
Write-Host "Ingest Automation - Full MG State" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

# Verify .env
if (-not (Test-Path ".env")) {
    Write-Host "ERROR: .env file not found" -ForegroundColor Red
    Write-Host "Copy from parent folder:" -ForegroundColor Yellow
    Write-Host "  Copy-Item ..\.env .env" -ForegroundColor Gray
    exit 1
}

# Set environment variables
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"
$env:INSECURE_TLS = "1"
Remove-Item Env:\MUNICIPALITY_FILTER -ErrorAction SilentlyContinue
Remove-Item Env:\MAX_PAGES -ErrorAction SilentlyContinue
Remove-Item Env:\START_FROM_PAGE -ErrorAction SilentlyContinue

Write-Host "State: MG (full)" -ForegroundColor Green
Write-Host "Filter: none (all municipalities)" -ForegroundColor Green
Write-Host "Max pages: unlimited" -ForegroundColor Green
Write-Host "TLS bypass: enabled" -ForegroundColor Green
Write-Host ""
Write-Host "Starting ingestion..." -ForegroundColor Cyan
Write-Host "Start time: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Run ingestion
npm run start

Write-Host ""
Write-Host "========================================" -ForegroundColor Gray
Write-Host "Ingestion finished" -ForegroundColor Yellow
Write-Host "End time: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Test API
Write-Host "Testing API..." -ForegroundColor Cyan
Set-Location ..
./test-api-production.ps1
