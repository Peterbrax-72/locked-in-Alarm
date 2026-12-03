// The alarm logic lives in ui/index.html and in the Kotlin files that
// store/android/patch-android.py adds to the generated Android project.
// Rust only hosts the web view.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Unsnooze");
}
