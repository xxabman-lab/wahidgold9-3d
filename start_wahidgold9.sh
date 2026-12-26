#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "================================================================"
echo "  wahidgold9 3D — Cross-Platform LAN Launcher (macOS / Linux)"
echo "================================================================"

if [ ! -f "dist/index.html" ]; then
  echo "[INFO] Building production bundle..."
  npm run build
fi

LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || ipconfig getifaddr en0 2>/dev/null || echo "localhost")
echo "Open on this computer: http://localhost:8090"
echo "Open on tablet/phone (same Wi-Fi): http://${LOCAL_IP}:8090"
echo ""

if command -v open >/dev/null 2>&1; then open "http://localhost:8090"; fi
python3 -m http.server 8090 --directory dist --bind 0.0.0.0
