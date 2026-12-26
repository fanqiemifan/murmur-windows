# Starts the Murmur local server at logon for the current user (no Administrator needed).
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\install-service.ps1
#   powershell -ExecutionPolicy Bypass -File .\install-service.ps1 -Remove
param(
    [switch]$Remove
)

$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$ShortcutName = "Murmur Server.lnk"
$Startup = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $Startup $ShortcutName

if ($Remove) {
    if (Test-Path $ShortcutPath) {
        Remove-Item $ShortcutPath -Force
        Write-Host "Removed $ShortcutPath"
    } else {
        Write-Host "Nothing to remove ($ShortcutPath not found)."
    }
    exit 0
}

$Python = Join-Path $Here ".venv\Scripts\pythonw.exe"
if (-not (Test-Path $Python)) {
    Write-Error "Create the virtual environment first (see README): $Python not found."
}
$Launcher = Join-Path $Here "run_server.py"

$Shell = New-Object -ComObject WScript.Shell
$Link = $Shell.CreateShortcut($ShortcutPath)
$Link.TargetPath = $Python
$Link.Arguments = "`"$Launcher`""
$Link.WorkingDirectory = $Here
$Link.WindowStyle = 7
$Link.Description = "Murmur local dictation server on 127.0.0.1:8765"
$Link.Save()
Write-Host "Installed startup shortcut: $ShortcutPath"
Write-Host "Logs: %USERPROFILE%\personal-input\logs\server.log"
Write-Host "Start now:  Start-Process `"$Python`" -ArgumentList `"$Launcher`" -WindowStyle Hidden"
Write-Host "Remove with: .\install-service.ps1 -Remove"
