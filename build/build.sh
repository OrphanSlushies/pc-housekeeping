#!/bin/bash
# Builds "PC Housekeeping-<version>-win-x64.zip" from ../app
set -e
cd "$(dirname "$0")"
VER=$(node -p "require('../app/package.json').version")
OUT="out/PC Housekeeping"
rm -rf out && mkdir -p "$OUT"
unzip -q electron.zip -d "$OUT"
rm -f "$OUT/resources/default_app.asar"
find "$OUT/locales" -name "*.pak" ! -name "en-US.pak" -delete
mv "$OUT/electron.exe" "$OUT/PC Housekeeping.exe"
STAGE=$(mktemp -d)
cp -r ../app/. "$STAGE/"
node tools/node_modules/@electron/asar/bin/asar.mjs pack "$STAGE" "$OUT/resources/app.asar"
rm -rf "$STAGE"
node tools/patch-exe.js "$OUT/PC Housekeeping.exe" icon.ico "$VER"
cp "../HOW TO INSTALL.txt" "out/"
(cd out && zip -qr -9 "PC-Housekeeping-$VER-win-x64.zip" "PC Housekeeping" "HOW TO INSTALL.txt")
# small app-only update the running app can install itself
(cd out && mkdir -p upd && cp "PC Housekeeping/resources/app.asar" upd/ && cp ../../app/CHANGES.txt upd/ && cd upd && zip -q -9 "../pc-housekeeping-update-v$VER.zip" app.asar CHANGES.txt) && rm -rf out/upd
ls -la out/*.zip
