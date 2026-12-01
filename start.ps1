param([switch]$Production)
$ErrorActionPreference = "Stop"
$repositoryRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendScript = Join-Path $repositoryRoot "backend\scripts\start-django.ps1"
$frontendScript = Join-Path $repositoryRoot "backend\scripts\start-frontend.ps1"

if ($Production) {
    $pythonExecutable = Join-Path $repositoryRoot "backend\.venv\Scripts\python.exe"
    if (-not (Test-Path -LiteralPath $pythonExecutable)) { throw "Primero prepará backend\.venv e instalá backend\requirements.txt." }
    Push-Location (Join-Path $repositoryRoot "backend")
    try { & $pythonExecutable manage.py serve --settings=config.production; if ($LASTEXITCODE -ne 0) { throw "No se pudo iniciar producción. Revisá el mensaje anterior." } }
    finally { Pop-Location }
    exit
}
# Terminales interactivas para que el desarrollador vea errores y pueda usar Ctrl+C.
Start-Process powershell.exe -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-File", ('"' + $backendScript + '"'))
Start-Process powershell.exe -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-File", ('"' + $frontendScript + '"'))

Write-Host "Talca Personas: React + Django." -ForegroundColor Green
Write-Host "Abrí http://127.0.0.1:5000. API: http://127.0.0.1:8000."
Write-Host "No se inicia Flask, no se ejecutan migraciones ni se inicia el sincronizador."
