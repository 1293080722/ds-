@echo off
setlocal
cd /d "%~dp0"
set "APP_PORT=%~1"
if "%APP_PORT%"=="" set "APP_PORT=8765"

where python >nul 2>nul
if %errorlevel%==0 (
  set "PYCMD=python"
) else (
  where py >nul 2>nul
  if errorlevel 1 (
    echo Python 3.10+ was not found. Install it and add python to PATH.
    pause
    exit /b 1
  )
  set "PYCMD=py -3"
)

echo Starting TouziKexue Clone at http://127.0.0.1:%APP_PORT%/
echo Press Ctrl+C to stop.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:%APP_PORT%/'"
%PYCMD% -X utf8 server.py --host 127.0.0.1 --port %APP_PORT%
if errorlevel 1 pause
endlocal
