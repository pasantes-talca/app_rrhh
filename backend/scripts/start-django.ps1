$ErrorActionPreference = "Stop"
$backendRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$pythonExecutable = Join-Path $backendRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $pythonExecutable)) {
    python -m venv (Join-Path $backendRoot ".venv")
    if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el entorno Python." }
    & $pythonExecutable -m pip install -r (Join-Path $backendRoot "requirements.txt")
    if ($LASTEXITCODE -ne 0) { throw "No se pudieron instalar las dependencias." }
}
# Django carga .env; no reinterpretar ni exponer sus secretos desde PowerShell.
Push-Location $backendRoot
try {
    & $pythonExecutable manage.py check
    if ($LASTEXITCODE -ne 0) { throw "Falló la comprobación de Django." }
    Write-Host "API Django de desarrollo: http://127.0.0.1:8000" -ForegroundColor Green
    & $pythonExecutable manage.py runserver 127.0.0.1:8000
    if ($LASTEXITCODE -ne 0) { throw "Django no pudo iniciarse." }
} finally { Pop-Location }
