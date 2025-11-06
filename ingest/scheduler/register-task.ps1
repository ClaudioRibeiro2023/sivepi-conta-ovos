# Registra tarefa agendada no Task Scheduler do Windows
# Executa ingestão automática em intervalos configuráveis

param(
    [ValidateSet("Hourly", "Daily", "EveryXHours")]
    [string]$Schedule = "Daily",
    [int]$Hour = 3,
    [int]$IntervalHours = 6,
    [string]$TaskName = "ContaOvos-Ingest-Auto",
    [string]$State = "MG",
    [int]$MaxPages = 50,
    [int]$ThrottleMs = 600
)

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ingestDir = Split-Path -Parent $scriptDir
$jobScript = Join-Path $scriptDir "run-ingest-job.ps1"

if (-not (Test-Path $jobScript)) {
    Write-Error "Script de job não encontrado: $jobScript"
    exit 1
}

# Verificar se já existe
$existingTask = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existingTask) {
    Write-Host "Tarefa '$TaskName' já existe. Removendo..." -ForegroundColor Yellow
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

# Criar ação
$action = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$jobScript`" -State $State -MaxPages $MaxPages -ThrottleMs $ThrottleMs" `
    -WorkingDirectory $ingestDir

# Criar trigger
switch ($Schedule) {
    "Hourly" {
        $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration ([TimeSpan]::MaxValue)
        Write-Host "Agendamento: A cada 1 hora" -ForegroundColor Cyan
    }
    "EveryXHours" {
        $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours $IntervalHours) -RepetitionDuration ([TimeSpan]::MaxValue)
        Write-Host "Agendamento: A cada $IntervalHours horas" -ForegroundColor Cyan
    }
    "Daily" {
        $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours($Hour))
        Write-Host "Agendamento: Diário às ${Hour}:00" -ForegroundColor Cyan
    }
}

# Configurações
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RunOnlyIfNetworkAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2)

# Registrar tarefa
Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Ingestão automática Conta Ovos (State=$State, MaxPages=$MaxPages)" `
    -User $env:USERNAME `
    -RunLevel Highest

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "Tarefa registrada com sucesso!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host "Nome: $TaskName" -ForegroundColor White
Write-Host "Agendamento: $Schedule" -ForegroundColor White
Write-Host "State: $State | MaxPages: $MaxPages | ThrottleMs: $ThrottleMs" -ForegroundColor White
Write-Host ""
Write-Host "Para testar agora: Start-ScheduledTask -TaskName '$TaskName'" -ForegroundColor Yellow
Write-Host "Para ver logs: dir '$ingestDir\logs'" -ForegroundColor Yellow
Write-Host "Para remover: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false" -ForegroundColor Yellow
Write-Host ""
