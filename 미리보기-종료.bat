@echo off
chcp 65001 >nul
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-preview.ps1"
set "PREVIEW_STATE=%ERRORLEVEL%"
timeout /t 2 /nobreak >nul 2>nul
exit /b %PREVIEW_STATE%
