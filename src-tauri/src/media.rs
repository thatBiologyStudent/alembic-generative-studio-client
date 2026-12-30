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
fn default_projects_dir<R: Runtime>(_app: &AppHandle<R>) -> Result<PathBuf, String> {
    let executable = std::env::current_exe().map_err(error)?;
    let root = executable
        .parent()
        .ok_or("Cannot find the installation folder.")?;
    Ok(root.join("projects"))
}

/// An app bundle can't hold user files (updates replace it, and it may be read-only): Pictures/Alembic instead.
#[cfg(target_os = "macos")]
fn default_projects_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app.path().picture_dir().map_err(error)?.join("Alembic"))
}

/// where the folder the user picked is remembered (inside the app's data folder)
#[cfg(any(windows, target_os = "macos"))]
fn root_setting<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(error)?.join("media-output-root.txt"))
}

#[cfg(any(windows, target_os = "macos"))]
fn custom_projects_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    let text = fs::read_to_string(root_setting(app).ok()?).ok()?;
    let path = PathBuf::from(text.trim());
    (path.is_absolute() && !text.trim().is_empty()).then_some(path)
}

#[cfg(any(windows, target_os = "macos"))]
fn projects_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    match custom_projects_dir(app) {
        Some(path) => Ok(path),
        None => default_projects_dir(app),
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct OutputRoot {
    root: String,
    /// a folder the user picked (false = the default)
    custom: bool,
    #[serde(default)]
    cancelled: bool,
}

#[cfg(any(windows, target_os = "macos"))]
fn describe_root<R: Runtime>(app: &AppHandle<R>, cancelled: bool) -> Result<OutputRoot, String> {
    Ok(OutputRoot {
        root: projects_dir(app)?.display().to_string(),
        custom: custom_projects_dir(app).is_some(),
        cancelled,
    })
}

#[cfg(target_os = "android")]
async fn android_root<R: Runtime>(app: &AppHandle<R>, command: &str) -> Result<OutputRoot, String> {
    app.state::<AndroidMedia<R>>()
        .0
        .run_mobile_plugin_async::<OutputRoot>(command, ())
        .await
        .map_err(error)
}

#[tauri::command]
pub async fn media_output_root<R: Runtime>(app: AppHandle<R>) -> Result<OutputRoot, String> {
    #[cfg(any(windows, target_os = "macos"))]
    return describe_root(&app, false);
    #[cfg(target_os = "android")]
    return android_root(&app, "root").await;
    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = app;
        Err("Native media output is unavailable on this platform.".into())
    }
}

/// Lets the user pick the folder project folders are created in.
#[tauri::command]
pub async fn choose_media_output_root<R: Runtime>(app: AppHandle<R>) -> Result<OutputRoot, String> {
    #[cfg(any(windows, target_os = "macos"))]
    {
        let start = projects_dir(&app).ok();
        let window = app.get_webview_window("main");
        let picked = tauri::async_runtime::spawn_blocking(move || {
            let mut dialog = rfd::FileDialog::new().set_title("Folder for Alembic projects");
            if let Some(dir) = start.filter(|d| d.is_dir()) {
                dialog = dialog.set_directory(dir);
            }
            if let Some(window) = window.as_ref() {
                dialog = dialog.set_parent(window);
            }
            dialog.pick_folder()
        })
        .await
        .map_err(error)?;
        let Some(dir) = picked else { return describe_root(&app, true) };
        // make sure Alembic can write there before using it
        let probe = dir.join(".alembic-write-test");
        fs::write(&probe, b"ok").map_err(|e| format!("Alembic cannot write to {}: {e}", dir.display()))?;
        let _ = fs::remove_file(probe);
        let setting = root_setting(&app)?;
        fs::create_dir_all(setting.parent().ok_or("Missing settings folder.")?).map_err(error)?;
        fs::write(setting, dir.display().to_string()).map_err(error)?;
        return describe_root(&app, false);
    }
    #[cfg(target_os = "android")]
    return android_root(&app, "chooseFolder").await;
    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = app;
        Err("Native media output is unavailable on this platform.".into())
    }
}

/// Back to the default folder (projects\ next to the app on Windows, Pictures/Alembic on macOS, DCIM/alembic on Android).
#[tauri::command]
pub async fn reset_media_output_root<R: Runtime>(app: AppHandle<R>) -> Result<OutputRoot, String> {
    #[cfg(any(windows, target_os = "macos"))]
    {
        let setting = root_setting(&app)?;
        if setting.exists() {
            fs::remove_file(setting).map_err(error)?;
        }
        return describe_root(&app, false);
    }
    #[cfg(target_os = "android")]
    return android_root(&app, "resetFolder").await;
    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = app;
        Err("Native media output is unavailable on this platform.".into())
    }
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
    sub: Option<String>,
) -> Result<(), String> {
    let sub = valid_sub(sub)?;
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

    #[cfg(any(windows, target_os = "macos"))]
    {
        let mut directory = projects_dir(&app)?.join(&folder);
        if !sub.is_empty() {
            directory = directory.join(&sub);
        }
        fs::create_dir_all(&directory).map_err(error)?;
        let target = directory.join(name);
        // a folder on another drive can't take a rename: copy, then drop the staged file
        if fs::rename(&stage, &target).is_err() {
            fs::copy(&stage, &target).map_err(error)?;
            let _ = fs::remove_file(&stage);
        }
        Ok(())
    }

    #[cfg(target_os = "android")]
    {
        #[derive(serde::Serialize)]
        struct Publish<'a> {
            stage: &'a std::path::Path,
            folder: &'a str,
            sub: &'a str,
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
                    sub: &sub,
                    name: &name,
                    mime: &mime,
                },
            )
            .await
            .map_err(error)?;
        fs::remove_file(stage).map_err(error)
    }

    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = (name, sub);
        Err("Native media output is unavailable on this platform.".into())
    }
}

/// '' (the project folder) or "rejected" (its subfolder for images that failed the AI check)
fn valid_sub(sub: Option<String>) -> Result<String, String> {
    match sub.as_deref() {
        None | Some("") => Ok(String::new()),
        Some("rejected") => Ok("rejected".into()),
        Some(_) => Err("Invalid output subfolder.".into()),
    }
}

fn valid_name(name: &str) -> bool {
    valid_folder(name) && name.len() <= 100 && name.contains('.')
}

/// Puts an already saved file into the project folder or its rejected/ subfolder.
/// true = it is there now; false = it was never saved (the caller writes it).
#[tauri::command]
pub async fn place_media<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    name: String,
    mime: String,
    sub: Option<String>,
) -> Result<bool, String> {
    let sub = valid_sub(sub)?;
    if !valid_folder(&folder) || !valid_name(&name) {
        return Err("Invalid project folder or file name.".into());
    }

    #[cfg(any(windows, target_os = "macos"))]
    {
        let _ = mime;
        let project = projects_dir(&app)?.join(&folder);
        let main = project.join(&name);
        let rejected = project.join("rejected").join(&name);
        let (target, other) = if sub.is_empty() { (main, rejected) } else { (rejected, main) };
        if target.exists() {
            return Ok(true);
        }
        if !other.exists() {
            return Ok(false);
        }
        fs::create_dir_all(target.parent().ok_or("Missing folder.")?).map_err(error)?;
        fs::rename(&other, &target).map_err(error)?;
        // leave no empty rejected/ folder behind
        if sub.is_empty() {
            let _ = fs::remove_dir(project.join("rejected"));
        }
        return Ok(true);
    }

    #[cfg(target_os = "android")]
    {
        #[derive(serde::Serialize)]
        struct Place<'a> {
            folder: &'a str,
            sub: &'a str,
            name: &'a str,
            mime: &'a str,
        }
        #[derive(serde::Deserialize)]
        struct Placed {
            placed: bool,
        }
        let r = app
            .state::<AndroidMedia<R>>()
            .0
            .run_mobile_plugin_async::<Placed>(
                "place",
                Place { folder: &folder, sub: &sub, name: &name, mime: &mime },
            )
            .await
            .map_err(error)?;
        return Ok(r.placed);
    }

    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = (app, mime, sub);
        Err("Native media output is unavailable on this platform.".into())
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct MediaFile {
    name: String,
    mime: String,
}

/// Deletes saved files of images deleted in Alembic (from the project folder and rejected/).
/// project = the whole project was deleted: its folder goes too once it is empty.
#[tauri::command]
pub async fn remove_media<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    files: Vec<MediaFile>,
    project: bool,
) -> Result<(), String> {
    if !valid_folder(&folder) || files.iter().any(|f| !valid_name(&f.name)) {
        return Err("Invalid project folder or file name.".into());
    }

    #[cfg(any(windows, target_os = "macos"))]
    {
        let dir = projects_dir(&app)?.join(&folder);
        let rejected = dir.join("rejected");
        for f in &files {
            for path in [dir.join(&f.name), rejected.join(&f.name)] {
                if path.exists() {
                    fs::remove_file(&path).map_err(error)?;
                }
            }
        }
        // remove_dir only removes empty folders: anything the user put there stays
        let _ = fs::remove_dir(&rejected);
        if project {
            let _ = fs::remove_dir(&dir);
        }
        return Ok(());
    }

    #[cfg(target_os = "android")]
    {
        #[derive(serde::Serialize)]
        struct Remove<'a> {
            folder: &'a str,
            files: &'a [MediaFile],
            project: bool,
        }
        app.state::<AndroidMedia<R>>()
            .0
            .run_mobile_plugin_async::<std::collections::HashMap<String, String>>(
                "remove",
                Remove { folder: &folder, files: &files, project },
            )
            .await
            .map_err(error)?;
        return Ok(());
    }

    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = (app, files, project);
        Err("Native media output is unavailable on this platform.".into())
    }
}

/// Opens a web link (or an obtainium:// link) in the system browser / the app that handles it.
#[tauri::command]
pub async fn open_external<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("obtainium://")) || url.len() > 2048 {
        return Err("Only https links can be opened.".into());
    }
    #[cfg(windows)]
    {
        let _ = app;
        return std::process::Command::new("explorer").arg(&url).spawn().map(|_| ()).map_err(error);
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app;
        return std::process::Command::new("open").arg(&url).spawn().map(|_| ()).map_err(error);
    }
    #[cfg(target_os = "android")]
    {
        #[derive(serde::Serialize)]
        struct Open<'a> {
            url: &'a str,
        }
        app.state::<AndroidMedia<R>>()
            .0
            .run_mobile_plugin_async::<std::collections::HashMap<String, String>>("openUrl", Open { url: &url })
            .await
            .map_err(error)?;
        return Ok(());
    }
    #[cfg(not(any(windows, target_os = "macos", target_os = "android")))]
    {
        let _ = (app, url);
        Err("Opening links is unavailable on this platform.".into())
    }
}
