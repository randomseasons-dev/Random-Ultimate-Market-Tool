use std::collections::HashMap;
use std::time::Duration;
use tauri::State;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

struct Http(reqwest::Client);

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

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> serde_json::Value {
    let pkg = app.package_info();
    serde_json::json!({ "name": pkg.name, "version": pkg.version.to_string() })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let client = reqwest::Client::builder()
        .user_agent(UA)
        .cookie_store(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .expect("http client");
    tauri::Builder::default()
        .manage(Http(client))
        .invoke_handler(tauri::generate_handler![http, app_info])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
