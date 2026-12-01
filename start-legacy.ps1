$ErrorActionPreference = "Stop"
Write-Warning "Reversión explícita: inicia Flask. No ejecutar junto al worker Django con escritura."
& (Join-Path $PSScriptRoot "backend\scripts\start-stable-flask.ps1")
