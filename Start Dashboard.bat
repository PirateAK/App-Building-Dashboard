@echo off
setlocal
cd /d "%~dp0app"
title App Building Dashboard
set "DASHBOARD_LOCAL=1"

where uv >nul 2>nul
if %errorlevel% neq 0 (
    echo First run: installing uv, please wait...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
    set "PATH=%USERPROFILE%\.local\bin;%PATH%"
)

if not exist .venv (
    echo First run: setting up the dashboard, please wait...
    call uv sync
)

echo.
echo  Dashboard starting at:  http://127.0.0.1:8080
echo  Your browser will open in a few seconds.
echo  Keep this window open while using the dashboard.
echo  To stop: close this window (or press Ctrl+C).
echo.
start "open-browser" /min cmd /c "timeout /t 4 /nobreak >nul & start "" http://127.0.0.1:8080"
uv run uvicorn main:app --host 127.0.0.1 --port 8080

echo.
echo Dashboard stopped.
pause
