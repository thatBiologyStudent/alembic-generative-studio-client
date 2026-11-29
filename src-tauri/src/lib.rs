mod media;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    builder
        .plugin(tauri_plugin_http::init())
        .plugin(media::init())
        .invoke_handler(tauri::generate_handler![
            media::media_output_root,
            media::stage_media_chunk,
            media::publish_media
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Alembic Studio Local");
}
