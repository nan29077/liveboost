@echo off
chcp 65001 >nul
setlocal
set FOUND=
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:"127.0.0.1:3095 .*LISTENING"') do (
  set FOUND=1
  taskkill /PID %%p /T /F >nul 2>nul
)
if defined FOUND (
  echo  라이브부스트 미리보기 서버^(3095^)를 종료했어요.
) else (
  echo  실행 중인 미리보기 서버가 없어요.
)
timeout /t 3 >nul
