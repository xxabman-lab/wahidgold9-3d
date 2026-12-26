@echo off
chcp 65001 >nul
title wahidgold9 3D — Geophysical 3D/4D Workstation
cd /d "%~dp0"

echo ================================================================
echo   wahidgold9 3D — Offline-First Cross-Platform Launcher
echo ================================================================
echo.
if not exist "dist\index.html" (
  echo [INFO] Building production bundle first...
  call npm run build
)

echo Local Wi-Fi URL for Android / iPhone / iPad / Mac on the same network:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  echo    http://%%a:8090
)
echo    http://localhost:8090
echo.
echo Press Ctrl+C to stop the server.
echo.

start "" "http://localhost:8090"
python -m http.server 8090 --directory dist --bind 0.0.0.0
