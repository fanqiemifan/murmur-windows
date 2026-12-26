# Builds the Windows installer with electron-builder into app\dist.
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1 -Dir    # unpacked folder only, faster
param(
    [switch]$Dir
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$App = Join-Path $Root 'app'

Push-Location $App
try {
    if (-not (Test-Path (Join-Path $App 'node_modules'))) {
        npm install
        if ($LASTEXITCODE -ne 0) { exit 1 }
    }
    if ($Dir) { npm run pack } else { npm run dist }
    if ($LASTEXITCODE -ne 0) { exit 1 }
    Write-Host ''
    Write-Host "Output: $(Join-Path $App 'dist')" -ForegroundColor Green
    Write-Host 'The packaged app bundles server sources; on first run it copies them to %APPDATA%\Murmur\server'
    Write-Host 'and can create the Python virtual environment from the UI (requires Python 3.10+ installed).'
} finally {
    Pop-Location
}
