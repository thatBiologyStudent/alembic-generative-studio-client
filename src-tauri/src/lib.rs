mod lansync;
mod media;
#[cfg(desktop)]
mod acp;
#[cfg(desktop)]
mod relay;
#[cfg(target_os = "macos")]
#[path = "webp.rs"]
mod webp_encoder;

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

    let builder = builder
        .plugin(tauri_plugin_http::init())
        .plugin(media::init())
        .manage(lansync::SyncServerState::default());

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            use tauri::Manager;
            app.manage(relay::start());
            #[cfg(target_os = "macos")]
            create_main_window(app)?;
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                blend_title_bar(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(target_os = "macos")]
            webp_encoder::encode_webp,
            media::media_output_root,
            media::choose_media_output_root,
            media::reset_media_output_root,
            media::stage_media_chunk,
            media::publish_media,
            media::place_media,
            media::remove_media,
            relay::sidecar_relay,
            relay::open_relay_page,
            acp::acp_spawn,
            acp::acp_send,
            acp::acp_kill,
            acp::acp_kill_all,
            media::open_external,
            lansync::sync_server_start,
            lansync::sync_server_stop,
            lansync::sync_respond,
            lansync::sync_local_addresses
        ]);
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        media::media_output_root,
        media::choose_media_output_root,
        media::reset_media_output_root,
        media::stage_media_chunk,
        media::publish_media,
        media::place_media,
        media::remove_media,
        media::open_external,
        lansync::sync_server_start,
        lansync::sync_server_stop,
        lansync::sync_respond,
        lansync::sync_local_addresses
    ]);

    builder
        .build(tauri::generate_context!())
        .expect("failed to run Alembic Studio Local")
        .run(|_app, event| {
            // agents started for chat (ACP) must not outlive the app
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = event {
                acp::acp_kill_all();
            }
            #[cfg(mobile)]
            let _ = event;
        });
}

/// WKWebView ignores downloads (backups, saved images) and links to new windows unless the app handles them,
/// so on macOS the window is created here ("create": false in tauri.macos.conf.json).
#[cfg(target_os = "macos")]
fn create_main_window(app: &tauri::App) -> tauri::Result<()> {
    use tauri::webview::{DownloadEvent, NewWindowResponse, WebviewWindowBuilder};
    let config = app.config().app.windows.first().expect("main window config").clone();
    WebviewWindowBuilder::from_config(app, &config)?
        // the destination is already a free name in ~/Downloads
        .on_download(|_, event| {
            if let DownloadEvent::Finished { success: false, url, .. } = event {
                eprintln!("Download failed: {url}");
            }
            true
        })
        .on_new_window(|url, _| match url.scheme() {
            "http" | "https" | "mailto" => {
                let _ = std::process::Command::new("open").arg(url.as_str()).spawn();
                NewWindowResponse::Deny
            }
            // blob: = "Open original in new tab"
            "blob" => NewWindowResponse::Allow,
            _ => NewWindowResponse::Deny,
        })
        .build()?;
    Ok(())
}

/// Paints the Windows 11 title bar in the app's background colour (#0c0c0f) with light text, so it blends in.
#[cfg(windows)]
fn blend_title_bar(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE};
    let Ok(hwnd) = window.hwnd() else { return };
    let hwnd = hwnd.0 as windows_sys::Win32::Foundation::HWND;
    // COLORREF is 0x00BBGGRR
    let caption: u32 = 0x000f0c0c;
    let text: u32 = 0x00e6e4e4;
    let dark: i32 = 1;
    unsafe {
        DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE as u32, &dark as *const _ as _, 4);
        DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR as u32, &caption as *const _ as _, 4);
        DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR as u32, &text as *const _ as _, 4);
    }
}
