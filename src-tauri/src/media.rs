use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::PathBuf,
};

use tauri::{
    ipc::{InvokeBody, Request},
    plugin::{Builder, TauriPlugin},
    AppHandle, Manager, Runtime,
};

#[cfg(target_os = "android")]
struct AndroidMedia<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("alembic-media")
        .setup(|app, _api| {
            #[cfg(target_os = "android")]
            app.manage(AndroidMedia(_api.register_android_plugin(
                "com.alembicstudio.local",
                "MediaOutputPlugin",
            )?));
            let _ = app;
            Ok(())
        })
        .build()
}

fn error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn stage_path<R: Runtime>(app: &AppHandle<R>, id: &str) -> Result<PathBuf, String> {
    if !valid_folder(id)
        || id.len() > 80
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    {
        return Err("Invalid media ID.".into());
    }
    Ok(app
        .path()
        .app_cache_dir()
        .map_err(error)?
        .join("media-stage")
        .join(id))
}

#[cfg(windows)]
fn projects_dir() -> Result<PathBuf, String> {
    let executable = std::env::current_exe().map_err(error)?;
    let root = executable
        .parent()
        .ok_or("Cannot find the installation folder.")?;
    Ok(root.join("projects"))
}

#[tauri::command]
pub fn media_output_root() -> Result<String, String> {
    #[cfg(windows)]
    return Ok(projects_dir()?.display().to_string());
    #[cfg(target_os = "android")]
    return Ok("DCIM/alembic".into());
    #[cfg(not(any(windows, target_os = "android")))]
    Err("Native media output is unavailable on this platform.".into())
}

#[tauri::command]
pub fn stage_media_chunk<R: Runtime>(
    app: AppHandle<R>,
    request: Request<'_>,
) -> Result<(), String> {
    let headers = request.headers();
    let id = headers
        .get("x-alembic-id")
        .ok_or("Missing media ID.")?
        .to_str()
        .map_err(error)?;
    let offset: u64 = headers
        .get("x-alembic-offset")
        .ok_or("Missing media offset.")?
        .to_str()
        .map_err(error)?
        .parse()
        .map_err(error)?;
    #[cfg(target_os = "android")]
    let decoded: Vec<u8>;
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) => bytes.as_slice(),
        // The Android WebView serializes binary IPC as a JSON byte array.
        #[cfg(target_os = "android")]
        InvokeBody::Json(value) => {
            use serde::Deserialize;
            decoded = Vec::deserialize(value).map_err(error)?;
            decoded.as_slice()
        }
        #[cfg(not(target_os = "android"))]
        InvokeBody::Json(_) => return Err("Expected a binary media chunk.".into()),
    };
    let path = stage_path(&app, id)?;
    fs::create_dir_all(path.parent().ok_or("Missing staging folder.")?).map_err(error)?;
    let mut file = OpenOptions::new()
        .create(offset == 0)
        .write(true)
        .append(offset > 0)
        .truncate(offset == 0)
        .open(path)
        .map_err(error)?;
    if file.metadata().map_err(error)?.len() != offset {
        return Err("Media chunks arrived out of order.".into());
    }
    file.write_all(bytes).map_err(error)
}

fn valid_folder(folder: &str) -> bool {
    let stem = folder.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|prefix| {
        stem.strip_prefix(prefix).is_some_and(|n| {
            matches!(
                n,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
    });
    !reserved
        && !folder.is_empty()
        && folder.chars().count() <= 80
        && !folder.starts_with(['.', ' '])
        && !folder.ends_with(['.', ' '])
        && !folder
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
}

#[tauri::command]
pub async fn publish_media<R: Runtime>(
    app: AppHandle<R>,
    id: String,
    folder: String,
    extension: String,
    mime: String,
    size: u64,
) -> Result<(), String> {
    if !valid_folder(&folder)
        || extension.is_empty()
        || extension.len() > 8
        || !extension.bytes().all(|c| c.is_ascii_alphanumeric())
        || !(mime.starts_with("image/") || mime.starts_with("video/"))
    {
        return Err("Invalid project folder or media type.".into());
    }
    let stage = stage_path(&app, &id)?;
    let staged = OpenOptions::new()
        .read(true)
        .write(true)
        .open(&stage)
        .map_err(error)?;
    if size == 0 || staged.metadata().map_err(error)?.len() != size {
        return Err("The staged media file is incomplete.".into());
    }
    staged.sync_all().map_err(error)?;
    drop(staged);
    let name = format!("{id}.{extension}");

    #[cfg(windows)]
    {
        let directory = projects_dir()?.join(&folder);
        fs::create_dir_all(&directory).map_err(error)?;
        fs::rename(stage, directory.join(name)).map_err(error)
    }

    #[cfg(target_os = "android")]
    {
        #[derive(serde::Serialize)]
        struct Publish<'a> {
            stage: &'a std::path::Path,
            folder: &'a str,
            name: &'a str,
            mime: &'a str,
        }
        app.state::<AndroidMedia<R>>()
            .0
            .run_mobile_plugin_async::<std::collections::HashMap<String, String>>(
                "publish",
                Publish {
                    stage: &stage,
                    folder: &folder,
                    name: &name,
                    mime: &mime,
                },
            )
            .await
            .map_err(error)?;
        fs::remove_file(stage).map_err(error)
    }

    #[cfg(not(any(windows, target_os = "android")))]
    {
        let _ = name;
        Err("Native media output is unavailable on this platform.".into())
    }
}
