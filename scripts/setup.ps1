# Murmur for Windows — first-time setup.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Cuda     # also install NVIDIA CUDA 12 runtime wheels
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -SkipApp  # only the Python server
param(
    [switch]$Cuda,
    [switch]$SkipApp,
    [switch]$SkipServer
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Server = Join-Path $Root 'server'
$App = Join-Path $Root 'app'

function Find-SystemPython {
    $candidates = @(
        @{ Cmd = 'py'; Prefix = @('-3') },
        @{ Cmd = 'python'; Prefix = @() },
        @{ Cmd = 'python3'; Prefix = @() }
    )
    foreach ($cand in $candidates) {
        if (-not (Get-Command $cand.Cmd -ErrorAction SilentlyContinue)) { continue }
        try {
            $exeArgs = @($cand.Prefix) + @('-c', 'import sys; print(sys.executable)')
            $exe = & $cand.Cmd @exeArgs 2>$null | Select-Object -First 1
            if (-not $exe) { continue }
            $verArgs = @($cand.Prefix) + @('-c', 'import sys; print(sys.version_info[0], sys.version_info[1])')
            $ver = & $cand.Cmd @verArgs 2>$null | Select-Object -First 1
            if (-not $ver) { continue }
            $parts = $ver.Trim() -split '\s+'
            $major = [int]$parts[0]
            $minor = [int]$parts[1]
            if ($major -gt 3 -or ($major -eq 3 -and $minor -ge 10)) { return $exe.Trim() }
        } catch {
            continue
        }
    }
    return $null
}

Write-Host ''
Write-Host 'Murmur for Windows - setup' -ForegroundColor Cyan
Write-Host ''

if (-not $SkipServer) {
    $VenvDir = Join-Path $Server '.venv'
    $VenvPython = Join-Path $VenvDir 'Scripts\python.exe'
    if (-not (Test-Path $VenvPython)) {
        $sysPython = Find-SystemPython
        if (-not $sysPython) {
            Write-Host 'Python 3.10+ was not found.' -ForegroundColor Red
            Write-Host 'Install Python 3.12 from https://www.python.org/downloads/ and tick "Add python.exe to PATH", then re-run this script.'
            exit 1
        }
        Write-Host "Using system Python: $sysPython"
        & $sysPython -m venv $VenvDir
        if ($LASTEXITCODE -ne 0) { Write-Host 'Failed to create server\.venv' -ForegroundColor Red; exit 1 }
    }

    Write-Host 'Installing Python dependencies (fastapi, faster-whisper, ...) ...'
    & $VenvPython -m pip install --upgrade pip
    $pipArgs = @('-m', 'pip', 'install', '-r', (Join-Path $Server 'requirements.txt'))
    if ($Cuda) {
        $cudaReq = Join-Path $Server 'requirements-cuda.txt'
        if (Test-Path $cudaReq) {
            Write-Host 'Adding NVIDIA CUDA runtime wheels (~1 GB) ...'
            $pipArgs += @('-r', $cudaReq)
        }
    }
    & $VenvPython @pipArgs
    if ($LASTEXITCODE -ne 0) { Write-Host 'pip install failed' -ForegroundColor Red; exit 1 }

    $envFile = Join-Path $Server '.env'
    if (-not (Test-Path $envFile)) {
        Copy-Item (Join-Path $Server '.env.example') $envFile
        Write-Host 'Created server\.env (optional; you can also enter API keys in the app Settings).' -ForegroundColor Yellow
    }
}

if (-not $SkipApp) {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host 'Node.js 20+ was not found. Install it from https://nodejs.org/ then re-run.' -ForegroundColor Red
        exit 1
    }
    Write-Host 'Installing Electron app dependencies ...'
    Push-Location $App
    npm install
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { Write-Host 'npm install failed' -ForegroundColor Red; exit 1 }
}

Write-Host ''
Write-Host 'Setup complete.' -ForegroundColor Green
Write-Host 'Start the app (it starts the local server automatically):'
Write-Host '    powershell -ExecutionPolicy Bypass -File scripts\dev.ps1'
Write-Host 'or:'
Write-Host '    cd app; npm start'
Write-Host ''
Write-Host 'Notes:'
Write-Host '  - The first local transcription downloads the faster-whisper "small" model (~460 MB).'
Write-Host '  - Set POLISH_API_KEY in server\.env or in the app (Settings -> API Keys) to enable LLM clean-up.'
Write-Host '  - Change WHISPER_MODEL in server\.env (small | medium | large-v3 | large-v3-turbo) to trade speed for accuracy.'
