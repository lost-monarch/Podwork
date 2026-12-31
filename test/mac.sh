#!/bin/bash
# Installs this version on a real Mac, then installs 1.2.0 and lets it update itself to this version.
# 1.2.0 is the published zip. Only its update address and key are swapped, for a local server and a throwaway key.
set -euo pipefail
cd "$(dirname "$0")/.."
A=/Applications/Podwork.app; V=$(sed -n 's/^VERSION=//p' install.sh); mkdir -p /tmp/shots /tmp/up
running() { pgrep -f "$A/Contents/MacOS/" >/dev/null; }
quit() { osascript -e 'quit app id "local.orca-jobs"' || pkill -f "$A/Contents/MacOS/" || true; for _ in $(seq 40); do running || return 0; sleep 0.25; done; echo "FAIL: didn't quit"; exit 1; }
has() { plutil -extract CFBundleShortVersionString raw "$A/Contents/Info.plist"; }
echo "== fresh install"; bash install.sh; sleep 6; running; [ "$(has)" = "$V" ]; codesign --verify --deep --strict "$A"; echo "PASS fresh install of $V opens"
screencapture -x /tmp/shots/fresh.png || true; quit; rm -rf "$A"
echo "== install 1.2.0"; curl -fsSL -o /tmp/old.zip https://raw.githubusercontent.com/lost-monarch/podwork/main/downloads/podwork-1.2.0.zip; ditto -x -k /tmp/old.zip /tmp/old
export PATH="$(brew --prefix openssl@3)/bin:$PATH"
openssl genpkey -algorithm ed25519 -out /tmp/k.pem; PUB=$(openssl pkey -in /tmp/k.pem -pubout -outform DER | base64)
python3 - "$PUB" <<'P'
import json,sys
p='/tmp/old/podwork-1.2.0/app/package.json';d=json.load(open(p));d['updates']='http://127.0.0.1:8123/';d['updateKey']=sys.argv[1];json.dump(d,open(p,'w'))
P
bash /tmp/old/podwork-1.2.0/install.sh; sleep 5; running; [ "$(has)" = 1.2.0 ]; quit
rm -rf downloads latest.json latest.json.sig; python3 release.py /tmp/k.pem "- A test"; cp -R downloads latest.json latest.json.sig /tmp/up/
(cd /tmp/up && exec python3 -m http.server 8123 --bind 127.0.0.1 >/tmp/server.log 2>&1) & S=$!; trap 'kill $S' EXIT; sleep 1
NODE_PATH=/tmp/pw/node_modules node test/mac.js || { cat "$HOME/Library/Application Support/ORCA Jobs/update/log.txt" || true; exit 1; }
for _ in $(seq 25); do [ "$(has 2>/dev/null)" = "$V" ] && running && break; sleep 1; done
echo "after the update: version $(has || echo none), $(running && echo running || echo not running)"; pgrep -fl "Podwork|install.sh" || true; ls -la /Applications | grep -i podwork || true
D="$HOME/Library/Application Support/ORCA Jobs"; ls -la "$D" "$D/update" 2>&1 | tail -30; cat "$D/update/log.txt" 2>/dev/null || echo "(no log left)"
[ "$(has)" = "$V" ] || { echo "FAIL: wrong version"; exit 1; }
running || { echo "FAIL: not reopened"; exit 1; }
codesign --verify --deep --strict "$A" || { echo "FAIL: signature"; exit 1; }
sleep 3; screencapture -x /tmp/shots/updated.png || true
[ ! -e "$D/update" ] || { echo "FAIL: update folder left"; exit 1; }
grep -qE '"cores": *"?2\b' "$D/settings.json" || { echo "FAIL: settings lost"; cat "$D/settings.json"; exit 1; }
echo "PASS 1.2.0 updated itself to $V, reopened and kept its settings"
quit
