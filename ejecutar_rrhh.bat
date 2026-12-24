@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.venv\Scripts\python.exe" (
  echo Falta backend\.venv. Prepara el entorno Python antes de iniciar.
  pause
  exit /b 1
)
if not exist "frontend\dist\index.html" (
  echo Falta compilar React. Ejecuta npm.cmd run build desde frontend.
  pause
  exit /b 1
)
cd backend
".venv\Scripts\python.exe" manage.py servir_rrhh --lan --sync-trilay --news-worker --settings=config.production
set "RRHH_EXIT_CODE=%errorlevel%"
if not "%RRHH_EXIT_CODE%"=="0" pause
exit /b %RRHH_EXIT_CODE%
