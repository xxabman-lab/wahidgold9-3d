#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if [ ! -f "dist/index.html" ]; then
  echo "[INFO] Building dist bundle..."
  npm run build
fi

python3 backend/https_server.py
