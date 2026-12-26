@echo off
rem Windows wrapper for murmur-asr (same as upstream ./murmur-asr)
setlocal
"%~dp0.venv\Scripts\python.exe" "%~dp0murmur_asr.py" %*
