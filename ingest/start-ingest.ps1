# Script para iniciar ingestão em nova janela
# Mantém a janela aberta para monitoramento

Write-Host ""
Write-Host "🔄 INICIANDO INGESTÃO - Conta Ovos API" -ForegroundColor Cyan
Write-Host "======================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "📍 Pasta: $(Get-Location)" -ForegroundColor Gray
Write-Host "🕐 Início: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""

# Definir variáveis de ambiente para bypass de TLS e filtros opcionais
$env:NODE_TLS_REJECT_UNAUTHORIZED = '0'
$env:INSECURE_TLS = '1'

# Executar ingestão
npm run start

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "⏹️  Ingestão finalizada" -ForegroundColor Yellow
Write-Host "🕐 Término: $(Get-Date -Format 'HH:mm:ss')" -ForegroundColor Gray
Write-Host ""
Write-Host "Pressione qualquer tecla para fechar..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
