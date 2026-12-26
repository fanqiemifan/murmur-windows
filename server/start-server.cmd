@echo off
rem Starts the Murmur local server in this console window.
setlocal
cd /d "%~dp0"
".venv\Scripts\python.exe" "run_server.py" %*
