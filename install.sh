#!/bin/bash
# Instala o host nativo (Firefox + navegadores Chromium) e monta as extensões em dist/.
set -e
cd "$(dirname "$0")"
command -v yt-dlp >/dev/null || { echo "Falta o yt-dlp: brew install yt-dlp"; exit 1; }
command -v ffmpeg >/dev/null || { echo "Falta o ffmpeg: brew install ffmpeg"; exit 1; }

# O host é copiado para fora de Downloads/Documentos/Desktop: o macOS (TCC) impede o navegador de executar scripts dessas pastas.
HOSTDIR="$HOME/Library/Application Support/YTDownloader"
HOST="$HOSTDIR/ytdl_host.py"
mkdir -p "$HOSTDIR"
cp host/ytdl_host.py "$HOST" && chmod +x "$HOST"

CHROME_ID="elkcommngmlmijhpaholibfapnmfkede"  # fixo pela "key" do extension/manifest.chrome.json
S="$HOME/Library/Application Support"
python3 - "$HOST" "$CHROME_ID" "$S" <<'PY'
import json, os, sys
host, cid, s = sys.argv[1:]
base = {"name": "ytdl_host", "description": "YT Downloader (yt-dlp)", "path": host, "type": "stdio"}
targets = [(f"{s}/Mozilla", {"allowed_extensions": ["ytdl@local"]})]
chromium = ["Google/Chrome", "Google/Chrome Beta", "Chromium", "BraveSoftware/Brave-Browser", "Microsoft Edge"]
targets += [(f"{s}/{c}", {"allowed_origins": [f"chrome-extension://{cid}/"]}) for c in chromium]
for d, allow in targets:
    if os.path.isdir(d) or d.endswith("Mozilla"):  # só registra em navegadores instalados (Firefox sempre)
        os.makedirs(f"{d}/NativeMessagingHosts", exist_ok=True)
        with open(f"{d}/NativeMessagingHosts/ytdl_host.json", "w") as f:
            json.dump({**base, **allow}, f, indent=2)
        print("Host registrado em", d)
PY

./build.sh
echo
echo "Firefox: about:debugging > Este Firefox > Carregar extensão temporária > $PWD/dist/firefox/manifest.json"
echo "Chrome/Brave/Edge: chrome://extensions > Modo desenvolvedor > Carregar sem compactação > $PWD/dist/chrome"
