# Starts the server if it is not already listening, then launches the Electron app.
#   powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\dev.ps1 -NoServer
param(
    [switch]$NoServer,
    [switch]$Hidden
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Server = Join-Path $Root 'server'
$App = Join-Path $Root 'app'

if (-not $NoServer) {
    $healthy = $false
    try {
        $null = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/health' -TimeoutSec 2
        $healthy = $true
    } catch { }
    if (-not $healthy) {
        $py = Join-Path $Server '.venv\Scripts\python.exe'
        if (-not (Test-Path $py)) {
            Write-Host 'server\.venv not found. Run scripts\setup.ps1 first.' -ForegroundColor Red
            exit 1
        }
        Write-Host 'Starting local server on http://127.0.0.1:8765 ...' -ForegroundColor Cyan
        Start-Process -FilePath $py -ArgumentList 'run_server.py' -WorkingDirectory $Server -WindowStyle Minimized
        # Wait for the server to bind before launching Electron. Otherwise Electron's health check
        # fails during startup and it spawns a second server that races for port 8765.
        $ready = $false
        for ($i = 0; $i -lt 60; $i++) {
            try {
                $null = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/health' -TimeoutSec 2
                $ready = $true
                break
            } catch {
                Start-Sleep -Milliseconds 500
            }
        }
        if (-not $ready) {
            Write-Host 'Local server did not become healthy within 30s; launching Electron anyway.' -ForegroundColor Yellow
        }
    }
}

Push-Location $App
try {
    $electronArgs = @('.')
    if ($Hidden) { $electronArgs += '--hidden' }
    & (Join-Path $App 'node_modules\.bin\electron.cmd') @electronArgs
} finally {
    Pop-Location
}
