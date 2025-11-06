# ============================================================================
# SCRIPT DE SETUP - VARIÁVEIS DE AMBIENTE
# ============================================================================
# 
# Este script ajuda a configurar as variáveis de ambiente necessárias
# para o pipeline Conta Ovos funcionar corretamente.
#
# USO: .\setup-env.ps1
#
# ============================================================================

Write-Host ""
Write-Host "🔧 SETUP DE VARIÁVEIS DE AMBIENTE - SIVEPI Conta Ovos Pipeline" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

# Verificar se .env já existe
$envFile = Join-Path $PSScriptRoot ".env"
$envManualFile = Join-Path $PSScriptRoot ".env.manual"

if (Test-Path $envFile) {
    Write-Host "⚠️  Arquivo .env já existe!" -ForegroundColor Yellow
    Write-Host ""
    $overwrite = Read-Host "Deseja sobrescrever? (S/N)"
    if ($overwrite -ne "S" -and $overwrite -ne "s") {
        Write-Host "❌ Operação cancelada." -ForegroundColor Red
        exit
    }
}

Write-Host ""
Write-Host "📝 Vamos configurar as variáveis de ambiente..." -ForegroundColor Green
Write-Host ""
Write-Host "Você pode obter todas essas informações no painel do Supabase:" -ForegroundColor Gray
Write-Host "https://supabase.com/dashboard" -ForegroundColor Blue
Write-Host ""

# ============================================================================
# 1. DATABASE_URL
# ============================================================================
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "1️⃣  DATABASE_URL" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
Write-Host "📍 Onde obter:" -ForegroundColor Yellow
Write-Host "   Settings → Database → Connection string → URI (aba)" -ForegroundColor Gray
Write-Host ""
Write-Host "📋 Formato esperado:" -ForegroundColor Yellow
Write-Host "   postgresql://postgres.[REF]:[SENHA]@db.[REF].supabase.co:6543/postgres" -ForegroundColor Gray
Write-Host ""

$databaseUrl = Read-Host "Cole o DATABASE_URL aqui"

# Validar formato básico
if ($databaseUrl -notmatch "^postgresql://") {
    Write-Host "⚠️  Atenção: A URL deve começar com 'postgresql://'" -ForegroundColor Yellow
    Write-Host "   Mas vou continuar mesmo assim..." -ForegroundColor Gray
}

# ============================================================================
# 2. SUPABASE_URL
# ============================================================================
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "2️⃣  SUPABASE_URL" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
Write-Host "📍 Onde obter:" -ForegroundColor Yellow
Write-Host "   Settings → API → Project URL" -ForegroundColor Gray
Write-Host ""
Write-Host "📋 Formato esperado:" -ForegroundColor Yellow
Write-Host "   https://[PROJECT_REF].supabase.co" -ForegroundColor Gray
Write-Host ""

$supabaseUrl = Read-Host "Cole o SUPABASE_URL aqui"

# Validar formato básico
if ($supabaseUrl -notmatch "^https://.*\.supabase\.co$") {
    Write-Host "⚠️  Atenção: A URL deve ser https://[algo].supabase.co" -ForegroundColor Yellow
    Write-Host "   Mas vou continuar mesmo assim..." -ForegroundColor Gray
}

# ============================================================================
# 3. SUPABASE_ANON_KEY
# ============================================================================
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "3️⃣  SUPABASE_ANON_KEY" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
Write-Host "📍 Onde obter:" -ForegroundColor Yellow
Write-Host "   Settings → API → Project API keys → anon public" -ForegroundColor Gray
Write-Host ""
Write-Host "📋 Características:" -ForegroundColor Yellow
Write-Host "   - É uma chave JWT longa (começa com eyJ...)" -ForegroundColor Gray
Write-Host "   - É a chave PÚBLICA (não a service_role)" -ForegroundColor Gray
Write-Host ""

$supabaseKey = Read-Host "Cole o SUPABASE_ANON_KEY aqui"

# Validar formato JWT
if ($supabaseKey -notmatch "^eyJ") {
    Write-Host "⚠️  Atenção: A chave deve começar com 'eyJ' (JWT)" -ForegroundColor Yellow
    Write-Host "   Verifique se copiou a chave correta (anon public)!" -ForegroundColor Yellow
}

# ============================================================================
# 4. MAX_PAGES (opcional)
# ============================================================================
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "4️⃣  MAX_PAGES (opcional)" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
Write-Host "📋 Descrição:" -ForegroundColor Yellow
Write-Host "   Limite de páginas para ETL (útil em testes)" -ForegroundColor Gray
Write-Host "   - Desenvolvimento: 5 ou 10" -ForegroundColor Gray
Write-Host "   - Produção: deixe vazio (sem limite)" -ForegroundColor Gray
Write-Host ""

$maxPages = Read-Host "MAX_PAGES (deixe vazio para sem limite)"

# ============================================================================
# Criar arquivo .env
# ============================================================================
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "💾 Criando arquivo .env..." -ForegroundColor Green
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""

$envContent = @"
# Gerado automaticamente por setup-env.ps1
# Data: $(Get-Date -Format "yyyy-MM-dd HH:mm:ss")
# NÃO COMMITE ESTE ARQUIVO NO GIT!

# String de conexão PostgreSQL do Supabase
DATABASE_URL=$databaseUrl

# URL da API do Supabase
SUPABASE_URL=$supabaseUrl

# Chave pública (anon) do Supabase
SUPABASE_ANON_KEY=$supabaseKey
"@

if ($maxPages) {
    $envContent += "`n`n# Limite de páginas para ETL (desenvolvimento)`nMAX_PAGES=$maxPages"
}

# Salvar arquivo
Set-Content -Path $envFile -Value $envContent -Encoding UTF8

Write-Host "✅ Arquivo .env criado com sucesso!" -ForegroundColor Green
Write-Host "   Localização: $envFile" -ForegroundColor Gray
Write-Host ""

# ============================================================================
# Testar configuração
# ============================================================================
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "🧪 Testar configuração?" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""

$test = Read-Host "Deseja executar o teste agora? (S/N)"

if ($test -eq "S" -or $test -eq "s") {
    Write-Host ""
    Write-Host "🚀 Executando teste..." -ForegroundColor Cyan
    Write-Host ""
    
    # Mudar para pasta api e executar teste
    $apiPath = Join-Path $PSScriptRoot "api"
    Push-Location $apiPath
    
    try {
        node test-api.mjs
    }
    catch {
        Write-Host ""
        Write-Host "❌ Erro ao executar teste: $_" -ForegroundColor Red
    }
    finally {
        Pop-Location
    }
}
else {
    Write-Host ""
    Write-Host "📝 Para testar manualmente depois, execute:" -ForegroundColor Yellow
    Write-Host "   cd api" -ForegroundColor Gray
    Write-Host "   node test-api.mjs" -ForegroundColor Gray
}

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host "✅ Setup concluído!" -ForegroundColor Green
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
Write-Host ""
Write-Host "📌 Próximos passos:" -ForegroundColor Cyan
Write-Host "   1. Se o teste passou: Fazer deploy no Netlify" -ForegroundColor Gray
Write-Host "   2. Configurar as mesmas variáveis no Netlify Functions" -ForegroundColor Gray
Write-Host "   3. Testar o endpoint em produção" -ForegroundColor Gray
Write-Host ""
