#!/usr/bin/env python3
"""Adds native alarm support to the Android project that `tauri android init` generates.

Run it after `npx tauri android init --ci` and before `npx tauri android build`.
It is safe to run twice. It
  1. copies the Kotlin files in store/android/kotlin into the app's package,
  2. rewrites the generated MainActivity.kt (keeping its package, imports and base class),
  3. copies the alarm sound files into res/raw,
  4. adds the permissions, receivers and service to AndroidManifest.xml.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
MAIN = ROOT / "src-tauri" / "gen" / "android" / "app" / "src" / "main"
TPL = ROOT / "store" / "android" / "kotlin"
MARK = "<!-- unsnooze-native -->"

PERMISSIONS = [
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.USE_FULL_SCREEN_INTENT",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
    "android.permission.WAKE_LOCK",
    "android.permission.VIBRATE",
    "android.permission.ACCESS_NOTIFICATION_POLICY",
    "android.permission.RECEIVE_BOOT_COMPLETED",
]

COMPONENTS = f"""
        {MARK}
        <receiver android:name="__PACKAGE__.AlarmReceiver" android:exported="false" />
        <receiver android:name="__PACKAGE__.BootReceiver" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
        <service android:name="__PACKAGE__.RingService" android:exported="false" android:foregroundServiceType="mediaPlayback" />
"""


def fail(msg: str) -> None:
    print(f"::error::{msg}")
    sys.exit(1)


manifest = MAIN / "AndroidManifest.xml"
if not manifest.exists():
    fail(f"{manifest} not found. Run `npx tauri android init --ci` first.")

found = list(MAIN.rglob("MainActivity.kt"))
if len(found) != 1:
    fail(f"expected exactly one generated MainActivity.kt, found {len(found)}")
activity = found[0]
text = activity.read_text()

m = re.search(r"(?m)^package\s+([\w.]+)", text)
if not m:
    fail("could not read the package name from MainActivity.kt")
pkg = m.group(1)

m = re.search(r"class\s+MainActivity\s*:\s*([\w.]+)\s*\(\s*\)", text)
if not m:
    fail("could not find the base class in MainActivity.kt:\n" + text)
base = m.group(1)

# 1. MainActivity.kt: keep the generated imports, add ours, use the generated base class.
tpl = (TPL / "MainActivity.kt.tpl").read_text()
own = set(re.findall(r"(?m)^import\s+.+$", tpl))
extra = [i for i in re.findall(r"(?m)^import\s+.+$", text) if i not in own]
tpl = tpl.replace("__IMPORTS__", "\n".join(extra)).replace("__SUPER__", base).replace("__PACKAGE__", pkg)
activity.write_text(tpl)

# 2. The other Kotlin files go next to it.
for src in sorted(TPL.glob("*.kt")):
    (activity.parent / src.name).write_text(src.read_text().replace("__PACKAGE__", pkg))

# 2b. Alarm sounds (rendered from ui/sounds.js) go into res/raw so the service can play them.
RAW = ROOT / "store" / "android" / "raw"
if RAW.exists():
    dest = MAIN / "res" / "raw"
    dest.mkdir(parents=True, exist_ok=True)
    for f in sorted(RAW.glob("*.ogg")):
        (dest / f.name).write_bytes(f.read_bytes())
    # Release builds strip resources that are only looked up by name; keep the sounds.
    (dest / "keep.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/snd_*" tools:shrinkMode="strict" />\n'
    )

# 2c. Launcher icons: make sure the generated ones replace Tauri's defaults in the Android project.
ICONS = ROOT / "src-tauri" / "icons" / "android"
if ICONS.exists():
    for src in ICONS.rglob("*"):
        if src.is_file() and src.parent.name.startswith(("mipmap", "drawable", "values")):
            dst = MAIN / "res" / src.parent.name / src.name
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(src.read_bytes())

# 2d. Use the chosen picture as the whole icon: without the adaptive-icon files Android shows the
#     plain launcher PNGs (the picture itself) instead of shrinking it inside a mask.
for xml in (MAIN / "res").glob("mipmap-anydpi*/ic_launcher*.xml"):
    xml.unlink()

# 3. Manifest.
xml = manifest.read_text()
if MARK not in xml:
    missing = [p for p in PERMISSIONS if p not in xml]
    perms = "".join(f'    <uses-permission android:name="{p}" />\n' for p in missing)
    i = xml.find("<application")
    if i < 0 or "</application>" not in xml:
        fail("AndroidManifest.xml has no <application> element")
    xml = xml[:i] + perms + "    " + xml[i:]
    xml = xml.replace("</application>", COMPONENTS.replace("__PACKAGE__", pkg) + "    </application>")
    manifest.write_text(xml)

print(f"patched Android project: package {pkg}, base class {base}")
print(f"  kotlin files: {', '.join(sorted(p.name for p in activity.parent.glob('*.kt')))}")
