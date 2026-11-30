#!/bin/bash
# Registra o host nativo no Firefox e empacota a extensão em ytdl.xpi.
set -e
cd "$(dirname "$0")"
command -v yt-dlp >/dev/null || { echo "Falta o yt-dlp: brew install yt-dlp"; exit 1; }
command -v ffmpeg >/dev/null || { echo "Falta o ffmpeg: brew install ffmpeg"; exit 1; }

# O host é copiado para fora de Downloads/Documentos/Desktop: o macOS (TCC) impede o Firefox de executar scripts dessas pastas.
HOSTDIR="$HOME/Library/Application Support/YTDownloader"
HOST="$HOSTDIR/ytdl_host.py"
DIR="$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
mkdir -p "$DIR" "$HOSTDIR"
cp host/ytdl_host.py "$HOST" && chmod +x "$HOST"
python3 - "$HOST" > "$DIR/ytdl_host.json" <<'PY'
import json, sys
print(json.dumps({"name": "ytdl_host", "description": "YT Downloader (yt-dlp)", "path": sys.argv[1],
                  "type": "stdio", "allowed_extensions": ["ytdl@local"]}, indent=2))
PY

rm -f ytdl.xpi && (cd extension && zip -qr ../ytdl.xpi .)
echo "Host registrado em $DIR/ytdl_host.json"
echo "Extensão empacotada em $PWD/ytdl.xpi"
