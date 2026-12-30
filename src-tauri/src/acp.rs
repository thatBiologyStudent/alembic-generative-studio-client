//! ACP agents (Gemini CLI, Mistral Vibe, Codex, …) for chat: starts the agent's command, passes JSON-RPC lines
//! between its stdin/stdout and the page, and stops it again. The page speaks the protocol itself.

use std::collections::{HashMap, VecDeque};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock};

use serde::Serialize;
use tauri::ipc::Channel;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{ChildStdin, Command};
use tokio::sync::Mutex;

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AcpEvent {
    Line { line: String },
    Exit { code: Option<i32>, stderr: String },
}

#[derive(Serialize)]
pub struct Spawned {
    id: String,
    cwd: String,
}

struct Proc {
    stdin: Arc<Mutex<ChildStdin>>,
    pid: Option<u32>,
}

static PROCS: LazyLock<std::sync::Mutex<HashMap<String, Proc>>> = LazyLock::new(Default::default);
static NEXT: AtomicU64 = AtomicU64::new(1);

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// The command runs through the shell (npx, .cmd files, PATH lookups), in an empty folder.
fn shell(command: &str) -> Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new("cmd");
        c.as_std_mut().creation_flags(CREATE_NO_WINDOW).args(["/D", "/S", "/C"]).raw_arg(format!("\"{command}\""));
        c
    }
    #[cfg(not(windows))]
    {
        let mut c = Command::new("sh");
        c.arg("-c").arg(command);
        // own process group, so stopping the agent also stops what it started (npx → node)
        c.process_group(0);
        #[cfg(target_os = "macos")]
        if let Some(path) = LOGIN_PATH.as_ref() {
            c.env("PATH", path);
        }
        c
    }
}

/// Apps opened from Finder get a bare PATH without Homebrew, nvm or ~/.local/bin: ask the user's shell for theirs.
#[cfg(target_os = "macos")]
static LOGIN_PATH: LazyLock<Option<String>> = LazyLock::new(|| {
    const MARK: &str = "__ALEMBIC_PATH__";
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let out = std::process::Command::new(shell)
            .args(["-ilc", &format!("echo {MARK}; /usr/bin/printenv PATH; echo {MARK}")])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output();
        let _ = tx.send(out);
    });
    // a shell profile that hangs must not block the agent for good
    let out = rx.recv_timeout(std::time::Duration::from_secs(8)).ok()?.ok()?;
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    let path = text.split(MARK).nth(1)?.trim().to_string();
    (!path.is_empty()).then_some(path)
});

#[tauri::command]
pub async fn acp_spawn(command: String, env: HashMap<String, String>, on_event: Channel<AcpEvent>) -> Result<Spawned, String> {
    let command = command.trim().to_string();
    if command.is_empty() {
        return Err("No command".into());
    }
    let cwd = std::env::temp_dir().join("alembic-acp-workspace");
    std::fs::create_dir_all(&cwd).map_err(|e| format!("Could not create the agent's folder: {e}"))?;
    let mut cmd = shell(&command);
    cmd.current_dir(&cwd)
        .envs(env.into_iter().filter(|(k, _)| !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("Could not start {command}: {e}"))?;
    let id = format!("acp{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let stderr = child.stderr.take().ok_or("no stderr")?;
    PROCS
        .lock()
        .unwrap()
        .insert(id.clone(), Proc { stdin: Arc::new(Mutex::new(stdin)), pid: child.id() });

    let tail: Arc<std::sync::Mutex<VecDeque<String>>> = Default::default();
    let err_tail = tail.clone();
    let err_task = tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if line.trim().is_empty() {
                continue;
            }
            let mut t = err_tail.lock().unwrap();
            t.push_back(line);
            if t.len() > 12 {
                t.pop_front();
            }
        }
    });
    let key = id.clone();
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let line = line.trim();
            if !line.is_empty() {
                let _ = on_event.send(AcpEvent::Line { line: line.to_string() });
            }
        }
        let _ = err_task.await;
        let code = child.wait().await.ok().and_then(|s| s.code());
        PROCS.lock().unwrap().remove(&key);
        let stderr = tail.lock().unwrap().iter().cloned().collect::<Vec<_>>().join("\n");
        let _ = on_event.send(AcpEvent::Exit { code, stderr });
    });
    Ok(Spawned { id, cwd: cwd.to_string_lossy().into_owned() })
}

#[tauri::command]
pub async fn acp_send(id: String, line: String) -> Result<(), String> {
    let stdin = PROCS.lock().unwrap().get(&id).map(|p| p.stdin.clone()).ok_or("The agent has stopped.")?;
    let mut w = stdin.lock().await;
    let mut data = line.into_bytes();
    if data.last() != Some(&b'\n') {
        data.push(b'\n');
    }
    w.write_all(&data).await.map_err(|e| format!("The agent has stopped: {e}"))?;
    w.flush().await.map_err(|e| e.to_string())
}

fn kill_tree(pid: Option<u32>) {
    let Some(pid) = pid else { return };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/pid", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("kill").args(["-TERM", "--", &format!("-{pid}")]).spawn();
    }
}

#[tauri::command]
pub fn acp_kill(id: String) {
    let p = PROCS.lock().unwrap().remove(&id);
    if let Some(p) = p {
        kill_tree(p.pid);
    }
}

/// Stops every agent: when the page reloads (its agents are lost) and when the app quits.
#[tauri::command]
pub fn acp_kill_all() {
    let all: Vec<Proc> = PROCS.lock().unwrap().drain().map(|(_, p)| p).collect();
    for p in all {
        kill_tree(p.pid);
    }
}
