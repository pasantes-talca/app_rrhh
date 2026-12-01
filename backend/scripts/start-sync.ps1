param([switch]$Apply, [switch]$Worker)
$ErrorActionPreference = "Stop"
$backendRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$pythonExecutable = Join-Path $backendRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $pythonExecutable)) { throw "Falta backend\.venv." }
$syncArguments = @("manage.py", "sync_trilay")
if ($Apply) { $syncArguments += "--apply" }
if ($Worker) { $syncArguments += "--worker" }
Push-Location $backendRoot
try { & $pythonExecutable @syncArguments; if ($LASTEXITCODE -ne 0) { throw "El sincronizador no completó la operación." } }
finally { Pop-Location }
