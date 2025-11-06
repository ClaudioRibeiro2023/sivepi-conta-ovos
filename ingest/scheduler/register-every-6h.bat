@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
pushd "%SCRIPT_DIR%" >nul 2>&1

echo.
echo ========================================
echo Registrando Tarefa Agendada
echo ========================================
echo.
echo Agendamento: A cada 6 horas
echo State: MG
echo MaxPages: 30
echo ThrottleMs: 600
echo.
echo IMPORTANTE: Esta operacao requer privilegios de administrador.
echo.
pause

powershell -NoProfile -ExecutionPolicy Bypass -File ".\register-task.ps1" -Schedule EveryXHours -IntervalHours 6 -State MG -MaxPages 30 -ThrottleMs 600

set "EXITCODE=%ERRORLEVEL%"
echo.
if %EXITCODE%==0 (
    echo Tarefa registrada! Verifique no Task Scheduler.
) else (
    echo Falha ao registrar tarefa. Codigo: %EXITCODE%
)
echo.
pause

popd >nul 2>&1
exit /b %EXITCODE%
