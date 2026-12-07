use futures_util::{SinkExt, StreamExt};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::Message;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

struct Http(reqwest::Client);

/// Open WebSocket connections: id -> sender of outgoing text (None = close).
struct Sockets {
    next: AtomicU64,
    map: Mutex<HashMap<u64, mpsc::UnboundedSender<Option<String>>>>,
}

/// CORS-free fetch for the web page. Returns the body text; an HTTP error status
/// comes back as Err("HTTP <code>: <start of body>").
#[tauri::command]
async fn http(
    http: State<'_, Http>,
    url: String,
    method: Option<String>,
    body: Option<String>,
    headers: Option<HashMap<String, String>>,
) -> Result<String, String> {
    let post = method.as_deref().map(|m| m.eq_ignore_ascii_case("POST")).unwrap_or(false);
    let mut req = if post { http.0.post(&url) } else { http.0.get(&url) };
    if let Some(h) = headers {
        for (k, v) in h {
            req = req.header(k, v);
        }
    }
    if let Some(b) = body {
        req = req.header(reqwest::header::CONTENT_TYPE, "application/json").body(b);
    }
    let resp = req.send().await.map_err(|e| format!("network: {e}"))?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| format!("read: {e}"))?;
    if !status.is_success() {
        let head: String = text.chars().take(300).collect();
        return Err(format!("HTTP {}: {}", status.as_u16(), head));
    }
    Ok(text)
}

/// WebSocket with custom headers (the web page cannot set Origin). Incoming text frames
/// are emitted as event "ws-msg" {id, data}; the end as "ws-close" {id, reason}.
#[tauri::command]
async fn ws_open(
    app: AppHandle,
    socks: State<'_, Sockets>,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<u64, String> {
    let mut req = url.as_str().into_client_request().map_err(|e| e.to_string())?;
    req.headers_mut().insert("User-Agent", HeaderValue::from_static(UA));
    if let Some(h) = headers {
        for (k, v) in h {
            let name = tokio_tungstenite::tungstenite::http::HeaderName::from_bytes(k.as_bytes()).map_err(|e| e.to_string())?;
            req.headers_mut().insert(name, HeaderValue::from_str(&v).map_err(|e| e.to_string())?);
        }
    }
    let (stream, _) = tokio::time::timeout(Duration::from_secs(15), tokio_tungstenite::connect_async(req))
        .await
        .map_err(|_| "connect timeout".to_string())?
        .map_err(|e| format!("connect: {e}"))?;
    let id = socks.next.fetch_add(1, Ordering::Relaxed) + 1;
    let (tx, mut rx) = mpsc::unbounded_channel::<Option<String>>();
    socks.map.lock().unwrap().insert(id, tx);
    let (mut write, mut read) = stream.split();
    tauri::async_runtime::spawn(async move {
        let reason;
        loop {
            tokio::select! {
                out = rx.recv() => match out {
                    Some(Some(text)) => {
                        if let Err(e) = write.send(Message::Text(text.into())).await { reason = format!("send: {e}"); break; }
                    }
                    _ => { let _ = write.send(Message::Close(None)).await; reason = "closed".into(); break; }
                },
                msg = read.next() => match msg {
                    Some(Ok(Message::Text(t))) => { let _ = app.emit("ws-msg", serde_json::json!({ "id": id, "data": t.to_string() })); }
                    Some(Ok(Message::Ping(p))) => { let _ = write.send(Message::Pong(p)).await; }
                    Some(Ok(Message::Close(_))) | None => { reason = "server closed".into(); break; }
                    Some(Err(e)) => { reason = format!("read: {e}"); break; }
                    _ => {}
                }
            }
        }
        let _ = app.emit("ws-close", serde_json::json!({ "id": id, "reason": reason }));
    });
    Ok(id)
}

#[tauri::command]
fn ws_send(socks: State<'_, Sockets>, id: u64, text: String) -> Result<(), String> {
    let map = socks.map.lock().unwrap();
    let tx = map.get(&id).ok_or("socket closed")?;
    tx.send(Some(text)).map_err(|_| "socket closed".to_string())
}

#[tauri::command]
fn ws_close(socks: State<'_, Sockets>, id: u64) {
    if let Some(tx) = socks.map.lock().unwrap().remove(&id) {
        let _ = tx.send(None);
    }
}

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> serde_json::Value {
    let pkg = app.package_info();
    serde_json::json!({ "name": pkg.name, "version": pkg.version.to_string() })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .user_agent(UA)
        .cookie_store(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .expect("http client");
    tauri::Builder::default()
        .manage(Http(client))
        .manage(Sockets { next: AtomicU64::new(0), map: Mutex::new(HashMap::new()) })
        .invoke_handler(tauri::generate_handler![http, ws_open, ws_send, ws_close, app_info])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
