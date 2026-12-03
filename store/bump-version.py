#!/usr/bin/env python3
"""Usage: python3 store/bump-version.py 0.2.0

Updates the version in package.json, tauri.conf.json and Cargo.toml together.
Android derives its versionCode from this number, so every APK you want to
install over the previous one needs a higher version."""
import json, pathlib, re, sys

if len(sys.argv) != 2 or not re.fullmatch(r"\d+\.\d+\.\d+", sys.argv[1]):
    sys.exit("usage: bump-version.py X.Y.Z")
v = sys.argv[1]
root = pathlib.Path(__file__).resolve().parents[1]

for rel in ("package.json", "src-tauri/tauri.conf.json"):
    p = root / rel
    d = json.loads(p.read_text())
    d["version"] = v
    p.write_text(json.dumps(d, indent=2) + "\n")

p = root / "src-tauri" / "Cargo.toml"
t = p.read_text()
t, n = re.subn(r'(?m)^version = "[^"]+"', f'version = "{v}"', t, count=1)
assert n == 1, "version line not found in Cargo.toml"
p.write_text(t)
print("bumped to", v)
