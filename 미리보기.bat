@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title LIVE BOOST 미리보기 (http://127.0.0.1:3095)

echo.
echo  ==============================================
echo    라이브부스트 미리보기
echo    주소: http://127.0.0.1:3095
echo  ==============================================
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-preview.ps1" -ForToggle
set "PREVIEW_STATE=%ERRORLEVEL%"
if "%PREVIEW_STATE%"=="2" goto :check_node
timeout /t 2 /nobreak >nul 2>nul
exit /b %PREVIEW_STATE%

:check_node
where node >nul 2>nul
if errorlevel 1 goto :no_node

if exist "node_modules\next\package.json" goto :start_server
echo  처음 실행이라 필요한 패키지를 설치합니다. 몇 분 걸릴 수 있어요...
call npm.cmd ci
if errorlevel 1 goto :install_failed

:start_server
echo  서버를 켜는 중이에요. 준비되면 브라우저가 자동으로 열립니다.
echo  미리보기.bat을 다시 실행하면 서버가 꺼져요.
echo.
if not defined LIVEBOOST_PREVIEW_NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){ try { $c=New-Object Net.Sockets.TcpClient('127.0.0.1',3095); $c.Close(); Start-Process 'http://127.0.0.1:3095'; break } catch { Start-Sleep 1 } }"
call npm.cmd run dev
set "PREVIEW_STATE=%ERRORLEVEL%"
echo.
echo  미리보기 서버가 종료되었어요.
timeout /t 2 /nobreak >nul 2>nul
exit /b %PREVIEW_STATE%

:no_node
echo  [오류] Node.js가 설치되어 있지 않아요.
echo  https://nodejs.org 에서 Node.js 24 이상을 설치한 뒤 다시 실행해 주세요.
pause
exit /b 1

:install_failed
echo  [오류] 패키지 설치에 실패했어요. 위의 오류 메시지를 확인해 주세요.
pause
exit /b 1
