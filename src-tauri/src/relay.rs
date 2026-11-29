//! Sidecar relay (desktop only).
//!
//! The Flow Sidecar and Bing Image Sidecar browser extensions only inject their page bridge into
//! Alembic pages on `localhost:5178`, `127.0.0.1:5178` or the website. The installed app's WebView
//! can't host a Chrome extension, so the app serves a small relay page on `127.0.0.1:5178`:
//! opened in the browser that has the extensions, the bridges inject into it, and the page passes
//! the bridge messages between the extensions and the app over WebSockets.
//!
//!   app WebView  ──ws /app?token=…──▶  this hub  ◀──ws /relay──  relay page (browser + extensions)
//!
//! The hub only forwards text messages. The app socket needs a random token that only the app
//! knows; relay sockets must come from the relay page's own origin. App messages go to one relay
//! page only (the newest), so a second open relay tab can't start a second generation.

use std::{
    collections::hash_map::RandomState,
    hash::{BuildHasher, Hasher},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::mpsc::{unbounded_channel, UnboundedSender},
};
use tokio_tungstenite::tungstenite::{
    handshake::server::{ErrorResponse, Request, Response},
    http::StatusCode,
    protocol::WebSocketConfig,
    Message,
};

pub const PORT: u16 = 5178;
const PAGE: &str = include_str!("relay.html");

#[derive(Clone, Serialize)]
pub struct RelayInfo {
    /// the relay page to open in the browser
    page: String,
    /// where the app's WebView connects (with the token)
    socket: String,
    /// why the relay isn't running (port taken), if it isn't
    error: Option<String>,
}

pub struct RelayState(pub Mutex<RelayInfo>);

#[derive(Default)]
struct Hub {
    app: Option<(u64, UnboundedSender<Message>)>,
    /// relay pages, oldest first; the last one is active
    relays: Vec<(u64, UnboundedSender<Message>)>,
    next_id: u64,
}

impl Hub {
    fn status(&self) -> Message {
        Message::text(format!("{{\"__relay\":\"status\",\"relays\":{}}}", self.relays.len()))
    }
    fn tell_app_status(&self) {
        if let Some((_, app)) = &self.app {
            let _ = app.send(self.status());
        }
    }
    fn mark_relays(&self) {
        let last = self.relays.len().saturating_sub(1);
        for (i, (_, tx)) in self.relays.iter().enumerate() {
            let role = if i == last { "active" } else { "standby" };
            let _ = tx.send(Message::text(format!("{{\"__relay\":\"{role}\"}}")));
        }
    }
}

fn random_token() -> String {
    let mut out = String::new();
    for i in 0..2u64 {
        let mut h = RandomState::new().build_hasher();
        h.write_u64(i);
        h.write_u128(SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        h.write_u32(std::process::id());
        out.push_str(&format!("{:016x}", h.finish()));
    }
    out
}

/// Starts the relay on 127.0.0.1:5178 in the background. Never fails: a taken port is reported in RelayInfo.
pub fn start() -> RelayState {
    let token = random_token();
    let page = format!("http://127.0.0.1:{PORT}/");
    let socket = format!("ws://127.0.0.1:{PORT}/app?token={token}");
    let std_listener = match std::net::TcpListener::bind(("127.0.0.1", PORT)) {
        Ok(l) => l,
        Err(e) => {
            return RelayState(Mutex::new(RelayInfo {
                page,
                socket,
                error: Some(format!(
                    "Port {PORT} is already in use ({e}). Close the other Alembic (for example start.bat) and restart the app."
                )),
            }))
        }
    };
    let _ = std_listener.set_nonblocking(true);
    let hub = Arc::new(Mutex::new(Hub::default()));
    tauri::async_runtime::spawn(async move {
        let listener = match TcpListener::from_std(std_listener) {
            Ok(l) => l,
            Err(_) => return,
        };
        loop {
            let Ok((stream, _)) = listener.accept().await else { continue };
            let hub = hub.clone();
            let token = token.clone();
            tauri::async_runtime::spawn(async move {
                let _ = handle(stream, hub, token).await;
            });
        }
    });
    RelayState(Mutex::new(RelayInfo { page, socket, error: None }))
}

#[derive(Clone, Copy, PartialEq)]
enum Role {
    App,
    Relay,
}

const ALLOWED_ORIGINS: [&str; 2] = ["http://127.0.0.1:5178", "http://localhost:5178"];

async fn handle(stream: TcpStream, hub: Arc<Mutex<Hub>>, token: String) -> std::io::Result<()> {
    // look at the request head without consuming it: WebSocket upgrades go to tungstenite
    let mut head = [0u8; 4096];
    let n = stream.peek(&mut head).await?;
    let text = String::from_utf8_lossy(&head[..n]).to_ascii_lowercase();
    if !text.contains("upgrade: websocket") {
        return serve_page(stream, &text).await;
    }

    let role = Mutex::new(None);
    let callback = |req: &Request, res: Response| -> Result<Response, ErrorResponse> {
        let deny = |code: StatusCode| {
            let mut r = ErrorResponse::new(None);
            *r.status_mut() = code;
            Err(r)
        };
        let origin = req.headers().get("origin").and_then(|v| v.to_str().ok()).unwrap_or("");
        match req.uri().path() {
            "/relay" if ALLOWED_ORIGINS.contains(&origin) => *role.lock().unwrap() = Some(Role::Relay),
            "/app" if req.uri().query().map_or(false, |q| q == format!("token={token}")) => *role.lock().unwrap() = Some(Role::App),
            _ => return deny(StatusCode::FORBIDDEN),
        }
        Ok(res)
    };
    let mut config = WebSocketConfig::default();
    // generated images travel as data URLs
    config.max_message_size = Some(512 << 20);
    config.max_frame_size = Some(512 << 20);
    let ws = match tokio_tungstenite::accept_hdr_async_with_config(stream, callback, Some(config)).await {
        Ok(ws) => ws,
        Err(_) => return Ok(()),
    };
    let Some(role) = role.into_inner().unwrap() else { return Ok(()) };

    let (mut sink, mut source) = ws.split();
    let (tx, mut rx) = unbounded_channel::<Message>();
    let id = {
        let mut h = hub.lock().unwrap();
        h.next_id += 1;
        let id = h.next_id;
        match role {
            Role::App => {
                h.app = Some((id, tx.clone()));
                let _ = tx.send(h.status());
            }
            Role::Relay => {
                h.relays.push((id, tx.clone()));
                h.mark_relays();
                h.tell_app_status();
            }
        }
        id
    };

    let writer = tauri::async_runtime::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sink.send(msg).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = source.next().await {
        match msg {
            Message::Text(_) => {
                let h = hub.lock().unwrap();
                match role {
                    Role::App => {
                        if let Some((_, relay)) = h.relays.last() {
                            let _ = relay.send(msg);
                        }
                    }
                    Role::Relay => {
                        // only the active relay page speaks for the extensions
                        if h.relays.last().map(|(r, _)| *r) == Some(id) {
                            if let Some((_, app)) = &h.app {
                                let _ = app.send(msg);
                            }
                        }
                    }
                }
            }
            Message::Ping(p) => {
                let _ = tx.send(Message::Pong(p));
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    {
        let mut h = hub.lock().unwrap();
        match role {
            Role::App => {
                if h.app.as_ref().map(|(a, _)| *a) == Some(id) {
                    h.app = None;
                }
            }
            Role::Relay => {
                h.relays.retain(|(r, _)| *r != id);
                h.mark_relays();
                h.tell_app_status();
            }
        }
    }
    drop(tx);
    writer.abort();
    Ok(())
}

async fn serve_page(mut stream: TcpStream, head: &str) -> std::io::Result<()> {
    // consume the request head
    let mut buf = vec![0u8; 8192];
    let _ = stream.read(&mut buf).await?;
    let path = head.split_whitespace().nth(1).unwrap_or("/");
    let (status, body, kind) = if path == "/" || path.starts_with("/?") {
        ("200 OK", PAGE, "text/html; charset=utf-8")
    } else {
        ("404 Not Found", "Not found", "text/plain; charset=utf-8")
    };
    let res = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(res.as_bytes()).await?;
    stream.shutdown().await
}

#[tauri::command]
pub fn sidecar_relay(state: tauri::State<RelayState>) -> RelayInfo {
    state.0.lock().unwrap().clone()
}

/// Opens the relay page in the default browser.
#[tauri::command]
pub fn open_relay_page() -> Result<(), String> {
    let url = format!("http://127.0.0.1:{PORT}/");
    #[cfg(windows)]
    let mut cmd = std::process::Command::new("explorer");
    #[cfg(target_os = "macos")]
    let mut cmd = std::process::Command::new("open");
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = std::process::Command::new("xdg-open");
    cmd.arg(&url).spawn().map(|_| ()).map_err(|e| e.to_string())
}
