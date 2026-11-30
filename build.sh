#!/bin/bash
# Monta dist/firefox e dist/chrome a partir de extension/ (cada um com o seu manifest).
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
for b in firefox chrome; do
  mkdir dist/$b
  cp extension/*.js extension/popup.html dist/$b/ && cp -r extension/icons dist/$b/
  cp extension/manifest.$b.json dist/$b/manifest.json
done
(cd dist/firefox && zip -qr ../ytdl.xpi .)
echo "dist/firefox, dist/chrome e dist/ytdl.xpi prontos"
