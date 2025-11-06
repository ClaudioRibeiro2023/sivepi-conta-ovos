@echo off
echo.
echo ========================================
echo Importando Tarefa Agendada (ADMIN)
echo ========================================
echo.
echo Este script deve ser executado COMO ADMINISTRADOR.
echo.
set "TASKNAME=ContaOvos-Ingest-Auto-V2"
set "TASKXML=%~dp0ContaOvos-Ingest-Auto-V2.xml"

schtasks /Create /TN "%TASKNAME%" /XML "%TASKXML%" /F
if errorlevel 1 (
  echo ❌ Falha ao criar a tarefa. Execute este script como Administrador.
  pause
  exit /b 1
)
echo ✅ Tarefa criada: %TASKNAME%
echo.
schtasks /Query /TN "%TASKNAME%" /V /FO LIST
echo.
echo Para executar agora:
echo    schtasks /Run /TN "%TASKNAME%"
echo Logs em: ..\logs\
echo.
pause
exit /b 0
