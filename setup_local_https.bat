@echo off
chcp 65001 >nul
title wahidgold9 3D V2.0 — Local HTTPS PWA & AR Server
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo [INFO] Building dist bundle first...
  call npm run build
)

echo Starting local HTTPS server (auto-generates SAN cert if needed)...
python backend\https_server.py
pause
