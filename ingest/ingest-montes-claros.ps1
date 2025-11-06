# Ingestao Prioritaria - Montes Claros
# Execute conectado no hotspot do celular

Write-Host ""
Write-Host "INGESTION - Montes Claros Priority" -ForegroundColor Cyan
Write-Host "===================================" -ForegroundColor Cyan
Write-Host ""

# Verificar .env
if (-not (Test-Path ".env")) {
    Write-Host "ERROR: .env file not found" -ForegroundColor Red
    Write-Host "Copy from parent folder:" -ForegroundColor Yellow
    Write-Host "  Copy-Item ..\.env .env" -ForegroundColor Gray
    exit 1
}

# Configurar variaveis de ambiente para Montes Claros
$env:MUNICIPALITY_FILTER = "Montes Claros"
$env:MAX_PAGES = "5000"
## Bypass TLS local (certificados corporativos/self-signed)
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

Write-Host "Municipality filter: $env:MUNICIPALITY_FILTER" -ForegroundColor Green
Write-Host "Max pages: $env:MAX_PAGES" -ForegroundColor Green
Write-Host ""
Write-Host "Starting ingestion..." -ForegroundColor Cyan
Write-Host "Start time: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Executar ingestao
npm run start

Write-Host ""
Write-Host "========================================" -ForegroundColor Gray
Write-Host "Ingestion finished" -ForegroundColor Yellow
Write-Host "End time: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Testar API
Write-Host "Testing API..." -ForegroundColor Cyan
cd ..
./test-api-production.ps1
