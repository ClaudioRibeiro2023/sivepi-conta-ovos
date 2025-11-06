# ============================================================================
# AUTOMAÇÃO: Iniciar Ingestão + Monitorar Progresso (Conta Ovos)
# ============================================================================
param(
  [switch]$Force6543,
  [string]$Municipality = "",
  [int]$MaxPages = 0,
  [int]$StartFromPage = 0,
  [string]$State = "",
  [int]$ThrottleMs = 0
)

Write-Host ""; Write-Host "🤖 Automatizador de Ingestão - Conta Ovos" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

# 1) Garantir .env presente (prioridade ingest/.env, senão copiar do root do pipeline)
$rootEnv = Join-Path $scriptDir "..\.env"
$ingestEnv = Join-Path $scriptDir ".env"
if (-not (Test-Path $ingestEnv) -and (Test-Path $rootEnv)) {
  Write-Host "📄 Copiando .env do root do pipeline para ingest/" -ForegroundColor Yellow
  Copy-Item $rootEnv $ingestEnv -Force
}

if (-not (Test-Path $ingestEnv)) {
  Write-Host "❌ .env não encontrado. Configure primeiro (setup-env.ps1)." -ForegroundColor Red
  exit 1
}

# 2) Ajustar DATABASE_URL: sslmode=require e fallback de porta (5432→6543) se necessário
$content = Get-Content $ingestEnv -Raw
$match = [regex]::Match($content, 'DATABASE_URL\s*=\s*(?<url>.+)')
if ($match.Success) {
  $dbUrl = $match.Groups['url'].Value.Trim()
  # Acrescentar sslmode=require
  if ($dbUrl -notmatch 'sslmode=') {
    if ($dbUrl -match '\?') { $dbUrl = "$dbUrl&sslmode=require" } else { $dbUrl = "$dbUrl?sslmode=require" }
  }
  
  # Extrair host/port com System.Uri (robusto)
  try {
    $uri = [System.Uri]$dbUrl
    $dbHost = $uri.Host
    $dbPort = $uri.Port
  } catch {
    # fallback regex simples
    ${dbHostMatch} = [regex]::Match($dbUrl, 'postgresql://[^@]+@(?<h>[^:/]+)')
    ${dbPortMatch} = [regex]::Match($dbUrl, ':(?<p>\d{2,5})/postgres')
    $dbHost = ${dbHostMatch}.Groups['h'].Value
    $dbPort = [int](${dbPortMatch}.Groups['p'].Value)
  }

  Write-Host "🌐 Testando conectividade: $($dbHost):$($dbPort)" -ForegroundColor Gray
  $ok = (Test-NetConnection $dbHost -Port $dbPort -InformationLevel Quiet)

  if (-not $ok -or $Force6543) {
    Write-Host "⚠️  Porta $($dbPort) indisponível. Testando porta 6543 (pooler)..." -ForegroundColor Yellow
    $ok6543 = (Test-NetConnection $dbHost -Port 6543 -InformationLevel Quiet)
    if ($ok6543) {
      # substituir porta por 6543 usando regex
      $dbUrl = ($dbUrl -replace ':(\d{2,5})/postgres', ':6543/postgres')
      Write-Host "✅ Usando porta 6543 (pooler)." -ForegroundColor Green
    } else {
      Write-Host "❌ Conectividade falhou nas portas 5432 e 6543." -ForegroundColor Red
      Write-Host "   Verifique rede/VPN/firewall e tente novamente." -ForegroundColor Yellow
    }
  } else {
    Write-Host "✅ Conectividade OK em $($dbHost):$($dbPort)" -ForegroundColor Green
  }

  # Salvar de volta
  $new = ($content -replace 'DATABASE_URL\s*=\s*.+', "DATABASE_URL=$dbUrl")
  Set-Content -Path $ingestEnv -Value $new -Encoding UTF8
  Write-Host "📝 DATABASE_URL atualizado (sslmode + porta verificada)." -ForegroundColor Green
}

# 3) Garantir dependências
if (-not (Test-Path (Join-Path $scriptDir 'node_modules'))) {
  Write-Host "📦 Instalando dependências (ingest/)..." -ForegroundColor Yellow
  npm install | Out-Null
}

# 4) Abrir janelas: ingestão e monitor
Write-Host "🚀 Iniciando ingestão em nova janela..." -ForegroundColor Cyan
# Variáveis de ambiente para a janela de ingestão (TLS já definido em start-ingest-clean.ps1)
$envSnippet = ""
if ($Municipality) {
  $envSnippet += "`$env:MUNICIPALITY_FILTER='$Municipality'; "
}
if ($MaxPages -gt 0) {
  $envSnippet += "`$env:MAX_PAGES='$MaxPages'; "
} else {
  $envSnippet += "Remove-Item Env:\MAX_PAGES -ErrorAction SilentlyContinue; "
}
if ($StartFromPage -gt 0) {
  $envSnippet += "`$env:START_FROM_PAGE='$StartFromPage'; "
} else {
  $envSnippet += "Remove-Item Env:\START_FROM_PAGE -ErrorAction SilentlyContinue; "
}
if ($State) {
  $envSnippet += "`$env:STATE='${State.ToUpper()}'; "
} else {
  $envSnippet += "Remove-Item Env:\STATE -ErrorAction SilentlyContinue; "
}
if ($ThrottleMs -gt 0) {
  $envSnippet += "`$env:THROTTLE_MS='$ThrottleMs'; "
} else {
  $envSnippet += "Remove-Item Env:\THROTTLE_MS -ErrorAction SilentlyContinue; "
}
if (-not $Municipality) {
  $envSnippet += "Remove-Item Env:\MUNICIPALITY_FILTER -ErrorAction SilentlyContinue; "
}
$ingestArgs = @(
  '-NoExit',
  '-Command',
  "$envSnippet & '.\start-ingest-clean.ps1'"
)
Start-Process powershell -ArgumentList $ingestArgs -WorkingDirectory $scriptDir

Start-Sleep -Seconds 2
Write-Host "Starting monitor in new window..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList '-NoExit', '-Command', 'node watch-status.mjs' -WorkingDirectory $scriptDir

Write-Host ""
Write-Host "OK: Ready! Two windows opened:" -ForegroundColor Green
Write-Host "   1) Ingest: logs per page (Page X saved ...)" -ForegroundColor Gray
Write-Host "   2) Monitor: counters every 15s" -ForegroundColor Gray
if ([string]::IsNullOrWhiteSpace($Municipality)) {
  $filterLabel = 'none'
} else {
  $filterLabel = $Municipality
}
if ($MaxPages -gt 0) {
  $maxPagesLabel = $MaxPages
} else {
  $maxPagesLabel = 'unlimited'
}
if ($StartFromPage -gt 0) {
  $startLabel = $StartFromPage
} else {
  $startLabel = 'auto(checkpoint)'
}
if ($State) { $stateLabel = $State.ToUpper() } else { $stateLabel = 'auto(MG)' }
if ($ThrottleMs -gt 0) { $thLabel = "$ThrottleMs ms" } else { $thLabel = 'default(600 ms)' }
Write-Host "   State: $stateLabel | Filter: $filterLabel | StartFromPage: $startLabel | MaxPages: $maxPagesLabel | Throttle: $thLabel | TLS bypass: ON" -ForegroundColor Gray
Write-Host ""
