#!/usr/bin/env python3
"""Makes downloads/podwork-VERSION.zip, latest.json and its signature, which the app reads to find updates.
Usage: release.py KEY.pem "What's new, one line per change". The version comes from app/package.json."""
import base64, hashlib, json, re, subprocess, sys, zipfile
from pathlib import Path

here = Path(__file__).resolve().parent
version = json.loads((here / "app/package.json").read_text())["version"]
if not re.search(rf"^VERSION={re.escape(version)}$", (here / "install.sh").read_text(), re.M):
    sys.exit("install.sh and app/package.json name different versions.")
if len(sys.argv) != 3 or not sys.argv[2].strip():
    sys.exit(__doc__)
name, out = f"podwork-{version}", here / "downloads" / f"podwork-{version}.zip"
if out.exists():
    sys.exit(f"{out.name} already exists. Give the new version its own number.")
out.parent.mkdir(exist_ok=True)
files = [here / f for f in ("README.md", "LICENSE", "NOTICES.txt", "install.sh", "icon.icns")] + sorted(p for p in (here / "app").rglob("*") if p.is_file())
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f, f"{name}/{f.relative_to(here)}")
latest = {"version": version, "file": f"downloads/{out.name}", "sha256": hashlib.sha256(out.read_bytes()).hexdigest(), "notes": sys.argv[2].strip()}
(here / "latest.json").write_text(json.dumps(latest, indent=2, ensure_ascii=False) + "\n")
sig = subprocess.run(["openssl", "pkeyutl", "-sign", "-rawin", "-inkey", sys.argv[1], "-in", here / "latest.json"], check=True, capture_output=True).stdout
(here / "latest.json.sig").write_text(base64.b64encode(sig).decode() + "\n")
print(json.dumps(latest, indent=2, ensure_ascii=False))
