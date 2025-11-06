@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
pushd "%SCRIPT_DIR%" >nul 2>&1

echo.
echo ========================================
echo Testando Job de Ingestao Automatica
echo ========================================
echo.
echo State: MG
echo MaxPages: 2 (teste)
echo ThrottleMs: 300
echo.
echo Executando...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File ".\run-ingest-job.ps1" -State MG -MaxPages 2 -ThrottleMs 300

set "EXITCODE=%ERRORLEVEL%"
echo.
if %EXITCODE%==0 (
    echo ========================================
    echo Job concluido com sucesso!
    echo ========================================
) else (
    echo ========================================
    echo Job falhou com codigo %EXITCODE%
    echo ========================================
)
echo.
echo Log salvo em: ..\logs\
echo.
pause

popd >nul 2>&1
exit /b %EXITCODE%
