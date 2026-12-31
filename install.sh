#!/bin/bash
# Installs Podwork on an Apple silicon Mac. Settings and results are kept if it's already there.
#   bash install.sh
# It downloads Electron (the open-source window the app runs in) from its official GitHub page, checks
# the download, puts the app inside it and signs it for this Mac. It doesn't need a password.
# The app's own Update button runs it as: install.sh --update PROCESS_ID APP. It then does everything
# except the swap while the app is open, says READY, and waits for the app to quit.
set -euo pipefail
cd "$(dirname "$0")"
VERSION=1.3.0
ELECTRON=44.13.3
SHA=ec1389a42e478861756d7d5d3ff57c32ae91ba925d364d6e3df1719fdef56ca6
NAME="Podwork"
BEFORE="ORCA Jobs"          # its name up to version 1.1
UPDATE="" APP=""
if [ "${1:-}" = --update ]; then UPDATE="$2"; APP="$3"; fi
ours() { grep -qE '"name": "(podwork|orca-jobs)"' "$1/Contents/Resources/app/package.json" 2>/dev/null; }
stop() { echo; echo "STOPPED: $1"; exit 1; }

[ "$(uname -s)" = Darwin ] || stop "This installer is for a Mac."
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ] || stop "This version is for Apple silicon Macs (M1 or later)."
[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] || stop "The app needs macOS 13 or later."
[ -f app/main.js ] || stop "The app folder is missing next to this script. Unzip the download again."

if [ -z "$APP" ]; then
  DEST=/Applications
  [ -w "$DEST" ] || { DEST="$HOME/Applications"; mkdir -p "$DEST"; }
  APP="$DEST/$NAME.app"
fi
DEST="$(dirname "$APP")"
[ -w "$DEST" ] || stop "This Mac account can't change apps in $DEST."
if [ -e "$APP" ]; then
  ours "$APP" || stop "There's already a different app at $APP. Move it first."
  if [ -z "$UPDATE" ] && pgrep -f "$APP/Contents/MacOS/" >/dev/null; then stop "Quit $NAME first, then run this again. Jobs on the PC keep running."; fi
fi
OLD="$DEST/$BEFORE.app"
if [ -n "$UPDATE" ] || ! ours "$OLD"; then OLD=""
elif pgrep -f "$OLD/Contents/MacOS/" >/dev/null; then stop "Quit $BEFORE first, then run this again. Jobs on the PC keep running."; fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
NEW="$WORK/new.app"
if [ "$(cat "$APP/Contents/Resources/electron-version" 2>/dev/null || true)" = "$ELECTRON" ]; then
  echo "Using the Electron that's already here"
  ditto "$APP" "$NEW"
  rm -rf "$NEW/Contents/Resources/app"
else
  echo "Downloading Electron $ELECTRON (about 120 MB)"
  curl -fL --retry 3 --progress-bar -o "$WORK/electron.zip" "https://github.com/electron/electron/releases/download/v$ELECTRON/electron-v$ELECTRON-darwin-arm64.zip" || stop "The download failed. Check the internet connection and try again."
  echo "Checking the download"
  [ "$(shasum -a 256 "$WORK/electron.zip" | cut -d' ' -f1)" = "$SHA" ] || stop "The download doesn't match the official one, so it wasn't used. Try again."
  ditto -x -k "$WORK/electron.zip" "$WORK/out"
  mv "$WORK/out/Electron.app" "$NEW"
  rm -f "$NEW/Contents/Resources/default_app.asar"
  echo "$ELECTRON" > "$NEW/Contents/Resources/electron-version"
fi

echo "Building the app"
mkdir "$NEW/Contents/Resources/app"
cp -RX app/ "$NEW/Contents/Resources/app/"
cp -X icon.icns "$NEW/Contents/Resources/podwork.icns"
set_key() { plutil -replace "$1" -string "$2" "$NEW/Contents/Info.plist"; }
set_key CFBundleName "$NAME"
set_key CFBundleDisplayName "$NAME"
set_key CFBundleIdentifier local.orca-jobs
set_key CFBundleShortVersionString "$VERSION"
set_key CFBundleVersion "$VERSION"
set_key CFBundleIconFile podwork.icns
set_key NSLocalNetworkUsageDescription "Podwork sends calculations to your PC and brings the results back."
codesign --force --deep --sign - "$NEW" 2>"$WORK/sign.log" || { cat "$WORK/sign.log"; stop "Couldn't sign the app."; }
codesign --verify --deep --strict "$NEW" || stop "The signed app didn't pass its check."

if [ -n "$UPDATE" ]; then
  echo READY
  for _ in $(seq 120); do kill -0 "$UPDATE" 2>/dev/null || break; sleep 0.5; done
  if kill -0 "$UPDATE" 2>/dev/null; then stop "The app didn't quit in time. Try again."; fi
fi
back() { [ -e "$APP" ] || [ ! -e "$WORK/old.app" ] || mv "$WORK/old.app" "$APP"; echo; echo "STOPPED: macOS didn't let the app be replaced. Run install.sh from the download instead."; [ -z "$UPDATE" ] || open "$APP"; exit 1; }
if [ -e "$APP" ]; then mv "$APP" "$WORK/old.app" || back; fi
mv "$NEW" "$APP" || back
echo
echo "Installed: $APP"
if [ -n "$OLD" ] && mv "$OLD" "$WORK/before.app"; then echo "It replaces $BEFORE. Your key, settings and jobs are still there."; fi
open "$APP"
