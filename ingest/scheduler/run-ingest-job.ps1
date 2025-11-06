# Scheduler de Ingestão Automática - Conta Ovos
# Executa ingestão incremental + recompute de agregados + log

param(
    [string]$State = "MG",
    [int]$MaxPages = 50,
    [int]$ThrottleMs = 600,
    [string]$LogDir = ""
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ingestDir = Split-Path -Parent $scriptDir

if (-not $LogDir) {
    $LogDir = Join-Path $ingestDir "logs"
}

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$logFile = Join-Path $LogDir "ingest_${timestamp}.log"

function Write-Log {
    param([string]$Message, [string]$Level = "INFO")
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] [$Level] $Message"
    Write-Host $line
    Add-Content -Path $logFile -Value $line
}

Write-Log "========================================" "INFO"
Write-Log "Iniciando job de ingestão automática" "INFO"
Write-Log "State: $State | MaxPages: $MaxPages | ThrottleMs: $ThrottleMs" "INFO"

try {
    # Configurações globais para todas as chamadas Node
    $env:NODE_TLS_REJECT_UNAUTHORIZED = "0"
    $env:NODE_NO_WARNINGS = "1"
    
    # 1) Obter checkpoint (última página)
    Write-Log "Obtendo checkpoint..." "INFO"
    Push-Location $ingestDir
    $env:STATE = $State
    
    # Capturar output completo (stderr+stdout)
    $checkResult = node check-latest-page.mjs 2>&1 | Out-String
    
    # Log: mostrar só primeiras linhas relevantes (sem warnings de TLS)
    $firstLines = ($checkResult -split "`n" | Where-Object { $_ -notmatch "NODE_TLS_REJECT" -and $_ -notmatch "Warning:" } | Select-Object -First 7) -join "`n"
    Write-Log "Checkpoint output (resumo):`n$firstLines" "INFO"
    
    # Extrair última página do output COMPLETO (flexível: aceita vários formatos)
    # Formatos aceitos: "Última página: 1442", "última página: 1442", "Página 1442 |"
    if ($checkResult -match "(?i)(?:Última página|última página):\s*(\d+)") {
        $lastPage = [int]$matches[1]
        $startPage = $lastPage + 1
        Write-Log "Última página processada: $lastPage. Iniciando em: $startPage" "INFO"
    } elseif ($checkResult -match "Página\s+(\d+)\s+\|") {
        $lastPage = [int]$matches[1]
        $startPage = $lastPage + 1
        Write-Log "Última página processada: $lastPage (via tabela). Iniciando em: $startPage" "INFO"
    } else {
        $startPage = 1
        Write-Log "Nenhum checkpoint encontrado no output. Iniciando da página 1." "WARN"
    }

    # 2) Executar ingestão
    Write-Log "Iniciando ingestão (páginas $startPage a $($startPage + $MaxPages - 1))..." "INFO"
    $env:START_FROM_PAGE = $startPage
    $env:MAX_PAGES = $MaxPages
    $env:THROTTLE_MS = $ThrottleMs
    
    $ErrorActionPreference = "Continue"
    $ingestOutput = npm run start 2>&1 | Out-String
    $ErrorActionPreference = "Stop"
    Write-Log "Ingestão concluída" "INFO"
    
    # Salvar últimas linhas do output (filtrar warnings de TLS)
    $lastLines = ($ingestOutput -split "`n" | Where-Object { $_ -notmatch "NODE_TLS_REJECT" -and $_ -notmatch "Warning:" } | Select-Object -Last 10) -join "`n"
    Write-Log "Últimas linhas da ingestão:`n$lastLines" "INFO"

    # 3) Recomputar agregados
    Write-Log "Iniciando recompute de agregados..." "INFO"
    $recomputeOutput = node recompute-municipio-counts.mjs 2>&1 | Out-String
    Write-Log "Recompute concluído" "INFO"
    Write-Log "Resultado:`n$recomputeOutput" "INFO"

    # 4) Validar ingestão
    Write-Log "Validando ingestão..." "INFO"
    $validateOutput = node validate-ingestion.mjs 2>&1 | Out-String
    Write-Log "Validação:`n$validateOutput" "INFO"

    Write-Log "Job concluído com sucesso!" "SUCCESS"
    Pop-Location
    exit 0

} catch {
    Write-Log "ERRO no job: $_" "ERROR"
    Write-Log "StackTrace: $($_.ScriptStackTrace)" "ERROR"
    Pop-Location
    exit 1
}
