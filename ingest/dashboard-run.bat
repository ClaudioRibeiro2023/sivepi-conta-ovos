@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
pushd "%SCRIPT_DIR%" >nul 2>&1
if "%DASHBOARD_PORT%"=="" set DASHBOARD_PORT=7000

rem Kill any existing process bound to the dashboard port to avoid EADDRINUSE
for /f "tokens=5" %%p in ('netstat -ano ^| findstr :%DASHBOARD_PORT%') do (
  taskkill /PID %%p /F >nul 2>&1
)

echo.
echo Iniciando Dashboard (porta %DASHBOARD_PORT%)...
echo Abrindo console do servidor em nova janela.
start "ContaOvos Dashboard" cmd /k "npm run dashboard"

echo Aguarde... abrindo navegador em seguida.
timeout /t 2 /nobreak >nul
start "" "http://localhost:%DASHBOARD_PORT%"

popd >nul 2>&1
exit /b 0
