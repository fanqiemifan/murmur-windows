@echo off
rem Windows wrapper for the MCP server/installer (same as upstream ./murmur-mcp)
setlocal
"%~dp0.venv\Scripts\python.exe" "%~dp0murmur_mcp.py" %*
