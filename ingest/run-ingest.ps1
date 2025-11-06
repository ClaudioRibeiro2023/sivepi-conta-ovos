param(
  [switch]$Force6543
)

Write-Host ""
Write-Host "Ingest Automation - Conta Ovos" -ForegroundColor Cyan
Write-Host "===============================" -ForegroundColor Cyan

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

# 1) Ensure .env present
$rootEnv = Join-Path $scriptDir "..\.env"
$ingestEnv = Join-Path $scriptDir ".env"
if (-not (Test-Path $ingestEnv) -and (Test-Path $rootEnv)) {
  Write-Host "Copying .env from pipeline root to ingest/" -ForegroundColor Yellow
  Copy-Item $rootEnv $ingestEnv -Force
}

if (-not (Test-Path $ingestEnv)) {
  Write-Host "ERROR: .env not found. Run setup-env.ps1 first." -ForegroundColor Red
  exit 1
}

# 2) Adjust DATABASE_URL: sslmode=require and port fallback
$content = Get-Content $ingestEnv -Raw
$match = [regex]::Match($content, 'DATABASE_URL\s*=\s*(?<url>.+)')
if ($match.Success) {
  $dbUrl = $match.Groups['url'].Value.Trim()
  # Add sslmode=require
  if ($dbUrl -notmatch 'sslmode=') {
    if ($dbUrl -match '\?') { $dbUrl = "$dbUrl&sslmode=require" } else { $dbUrl = "$dbUrl?sslmode=require" }
  }
  
  # Extract host/port using System.Uri
  try {
    $uri = [System.Uri]$dbUrl
    $dbHost = $uri.Host
    $dbPort = $uri.Port
  } catch {
    # fallback regex
    ${dbHostMatch} = [regex]::Match($dbUrl, 'postgresql://[^@]+@(?<h>[^:/]+)')
    ${dbPortMatch} = [regex]::Match($dbUrl, ':(?<p>\d{2,5})/postgres')
    $dbHost = ${dbHostMatch}.Groups['h'].Value
    $dbPort = [int](${dbPortMatch}.Groups['p'].Value)
  }

  Write-Host "Testing connectivity: $($dbHost):$($dbPort)" -ForegroundColor Gray
  $ok = (Test-NetConnection $dbHost -Port $dbPort -InformationLevel Quiet)

  if (-not $ok -or $Force6543) {
    Write-Host "Port $($dbPort) unavailable. Testing port 6543 (pooler)..." -ForegroundColor Yellow
    $ok6543 = (Test-NetConnection $dbHost -Port 6543 -InformationLevel Quiet)
    if ($ok6543) {
      $dbUrl = ($dbUrl -replace ':(\d{2,5})/postgres', ':6543/postgres')
      Write-Host "OK: Using port 6543 (pooler)." -ForegroundColor Green
    } else {
      Write-Host "ERROR: Connectivity failed on ports 5432 and 6543." -ForegroundColor Red
      Write-Host "Check network/VPN/firewall and try again." -ForegroundColor Yellow
    }
  } else {
    Write-Host "OK: Connectivity succeeded on $($dbHost):$($dbPort)" -ForegroundColor Green
  }

  # Save back
  $new = ($content -replace 'DATABASE_URL\s*=\s*.+', "DATABASE_URL=$dbUrl")
  Set-Content -Path $ingestEnv -Value $new -Encoding UTF8
  Write-Host "DATABASE_URL updated (sslmode + port verified)." -ForegroundColor Green
}

# 3) Ensure dependencies
if (-not (Test-Path (Join-Path $scriptDir 'node_modules'))) {
  Write-Host "Installing dependencies (ingest/)..." -ForegroundColor Yellow
  npm install | Out-Null
}

# 4) Open windows: ingest and monitor
Write-Host "Starting ingest in new window..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList '-NoExit', '-File', 'start-ingest-clean.ps1' -WorkingDirectory $scriptDir

Start-Sleep -Seconds 2
Write-Host "Starting monitor in new window..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList '-NoExit', '-Command', 'node watch-status.mjs' -WorkingDirectory $scriptDir

Write-Host ""
Write-Host "OK: Ready! Two windows opened:" -ForegroundColor Green
Write-Host "   1) Ingest: logs per page (Page X saved ...)" -ForegroundColor Gray
Write-Host "   2) Monitor: counters every 15s" -ForegroundColor Gray
Write-Host ""
