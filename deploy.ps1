# ============================================================================
# SCRIPT DE DEPLOY AUTOMÁTICO - SIVEPI Conta Ovos API
# ============================================================================

Write-Host ""
Write-Host "🚀 DEPLOY AUTOMÁTICO - SIVEPI Conta Ovos API" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

# Verificar se Netlify CLI está instalado
Write-Host "📋 Verificando Netlify CLI..." -ForegroundColor Yellow
$netlifyVersion = netlify --version 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Netlify CLI não encontrado!" -ForegroundColor Red
    Write-Host "   Instalando..." -ForegroundColor Yellow
    npm install -g netlify-cli
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Falha ao instalar Netlify CLI" -ForegroundColor Red
        exit 1
    }
}
Write-Host "✅ Netlify CLI: $netlifyVersion" -ForegroundColor Green
Write-Host ""

# Verificar autenticação
Write-Host "🔐 Verificando autenticação..." -ForegroundColor Yellow
$status = netlify status 2>&1
if ($status -match "not logged in") {
    Write-Host "⚠️  Não autenticado. Abrindo navegador para login..." -ForegroundColor Yellow
    netlify login
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Falha no login" -ForegroundColor Red
        exit 1
    }
}
Write-Host "✅ Autenticado com sucesso" -ForegroundColor Green
Write-Host ""

# Verificar se está na pasta correta
$currentPath = Get-Location
Write-Host "📂 Pasta atual: $currentPath" -ForegroundColor Gray
Write-Host ""

# Verificar se api/ existe
if (-not (Test-Path "api")) {
    Write-Host "❌ Pasta 'api/' não encontrada!" -ForegroundColor Red
    Write-Host "   Execute este script na pasta sivepi-contaovos-pipeline/" -ForegroundColor Yellow
    exit 1
}
Write-Host "✅ Pasta api/ encontrada" -ForegroundColor Green
Write-Host ""

# Verificar dependências
Write-Host "📦 Verificando dependências..." -ForegroundColor Yellow
Push-Location api
if (-not (Test-Path "node_modules")) {
    Write-Host "   Instalando dependências..." -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Falha ao instalar dependências" -ForegroundColor Red
        Pop-Location
        exit 1
    }
}
Pop-Location
Write-Host "✅ Dependências OK" -ForegroundColor Green
Write-Host ""

# Criar .netlify/state.json para linkar ao site existente
Write-Host "🔗 Linkando ao site existente..." -ForegroundColor Yellow
$netlifyDir = ".netlify"
if (-not (Test-Path $netlifyDir)) {
    New-Item -ItemType Directory -Path $netlifyDir | Out-Null
}

$stateJson = @{
    siteId = "e783e07a-c1f0-4018-a0ef-387fa5514e02"
} | ConvertTo-Json

Set-Content -Path "$netlifyDir/state.json" -Value $stateJson
Write-Host "✅ Site linkado: sivepi-contaovos-api" -ForegroundColor Green
Write-Host ""

# Fazer deploy de produção
Write-Host "🚀 Iniciando deploy de produção..." -ForegroundColor Cyan
Write-Host ""

# Deploy com parâmetros específicos para Functions
netlify deploy --prod --dir=api --functions=api

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
    Write-Host "✅ DEPLOY CONCLUÍDO COM SUCESSO!" -ForegroundColor Green
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
    Write-Host ""
    Write-Host "🌐 URL de Produção:" -ForegroundColor Cyan
    Write-Host "   https://sivepi-contaovos-api.netlify.app" -ForegroundColor White
    Write-Host ""
    Write-Host "🧪 Teste a API:" -ForegroundColor Cyan
    Write-Host "   https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas?uf=MG&pageSize=10" -ForegroundColor White
    Write-Host ""
    Write-Host "📊 Painel Netlify:" -ForegroundColor Cyan
    Write-Host "   https://app.netlify.com/sites/sivepi-contaovos-api" -ForegroundColor White
    Write-Host ""
} else {
    Write-Host ""
    Write-Host "❌ ERRO NO DEPLOY!" -ForegroundColor Red
    Write-Host ""
    Write-Host "📋 Logs disponíveis em:" -ForegroundColor Yellow
    Write-Host "   https://app.netlify.com/sites/sivepi-contaovos-api/deploys" -ForegroundColor White
    Write-Host ""
    exit 1
}

Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
