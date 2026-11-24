@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run-ai-web.ps1" %*
set "launch_status=%errorlevel%"
pause
exit /b %launch_status%
