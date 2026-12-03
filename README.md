# Unsnooze (Android)

An alarm clock that gets more disappointed every time you snooze.
Tauri v2 shell around `ui/index.html`, plus native Kotlin that rings the alarm with the screen off.

## Build the APK
1. Push this folder to a GitHub repo.
2. Actions tab > **Android APK** > Run workflow (or push a tag such as `v0.1.0` to also publish a release).
3. Download `Unsnooze-Android` from the run, or from the release.

Without signing secrets the APK is signed with a throwaway key. To keep one key across updates, add the
repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`.

## How the native part works
- `ui/index.html` sends every enabled alarm and its next 14 days of ring times to `window.UnsnoozeNative`.
- `AlarmStore.kt` schedules the next one with `AlarmManager.setAlarmClock` and chains to the next after each ring.
- `RingService.kt` plays the phone's alarm tone and posts a full-screen notification. When the UI loads it takes over.
- `store/android/patch-android.py` adds these files and the manifest entries after `tauri android init`.

Bump the version with `python3 store/bump-version.py 0.2.0` before an APK that must install over the previous one.
