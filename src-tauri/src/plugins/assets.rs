//! 插件资源协议。插件 HTML/JS/CSS 从应用数据目录按活动版本提供，
//! 响应带 CSP；HTML 在服务时注入 `window.hcm` SDK，插件无需自带桥接代码。

use super::{manifest, registry};
use std::{fs, path::{Path, PathBuf}};
use tauri::Manager;

const SDK: &str = include_str!(concat!(env!("OUT_DIR"), "/plugin_sdk.js"));
const MAX_ASSET: u64 = 20 * 1024 * 1024;

fn failure(message: &str) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(403)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .header("Cache-Control", "no-store")
        .body(message.as_bytes().to_vec())
        .expect("固定响应头")
}

fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "wasm" => "application/wasm",
        "txt" | "md" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn csp(manifest: &manifest::Manifest) -> String {
    let origins = manifest.network.origins.iter().filter(|origin| origin.starts_with("https://")).cloned().collect::<Vec<_>>().join(" ");
    let net = if origins.is_empty() { "'none'".to_owned() } else { origins.clone() };
    let images = if origins.is_empty() { "'self' data: blob:".to_owned() } else { format!("'self' data: blob: {origins}") };
    format!(
        "default-src 'none'; script-src 'unsafe-inline' http://hcmplug.localhost hcmplug:; style-src 'unsafe-inline' http://hcmplug.localhost hcmplug:; img-src {images}; font-src 'self' data: {origins}; media-src 'self' data: blob: {origins}; connect-src {net}; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts"
    )
}

/// 从两种 URL 形式里取 plugin id 与相对路径：
/// - Windows/Tauri：`http://hcmplug.localhost/<id>/<path>`
/// - 其它平台：`hcmplug://<id>/<path>`
fn target(url: &url::Url) -> Result<(String, String), String> {
    if url.username() != "" || url.password().is_some() || url.port().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("插件资源地址包含非法部分".into());
    }
    let path = url.path().trim_start_matches('/').to_owned();
    if url.scheme() == "hcmplug" {
        let id = url.host_str().ok_or("插件资源缺少插件 ID")?.to_owned();
        return Ok((id, path));
    }
    if matches!(url.scheme(), "http" | "https") && url.host_str() == Some("hcmplug.localhost") {
        let (id, rest) = path.split_once('/').ok_or("插件资源缺少路径")?;
        return Ok((id.to_owned(), rest.to_owned()));
    }
    Err("未知的插件资源地址".into())
}

fn inject_sdk(html: &str, plugin_id: &str) -> String {
    let marker = format!(
        "<script src=\"/__hcm/sdk.js\"></script><script>window.__HCM_PLUGIN_ID__={};</script>",
        serde_json::to_string(plugin_id).unwrap_or_else(|_| "\"\"".into())
    );
    let lower = html.to_ascii_lowercase();
    if let Some(index) = lower.find("<head") {
        if let Some(end) = lower[index..].find('>') {
            let at = index + end + 1;
            return format!("{}{}{}", &html[..at], marker, &html[at..]);
        }
    }
    if let Some(index) = lower.find("<html") {
        if let Some(end) = lower[index..].find('>') {
            let at = index + end + 1;
            return format!("{}<head>{}</head>{}", &html[..at], marker, &html[at..]);
        }
    }
    format!("<!DOCTYPE html><html><head>{marker}</head><body>{html}</body></html>")
}

fn resolve(data_root: &Path, id: &str, relative: &str) -> Result<(PathBuf, manifest::Manifest), String> {
    if !manifest::relative_path_ok(relative) { return Err("插件资源路径无效".into()); }
    let manifest = registry::enabled_manifest(data_root, id)?;
    let dir = registry::active_dir(data_root, id)?;
    let path = dir.join(relative);
    if !path.starts_with(&dir) { return Err("插件资源越界".into()); }
    let meta = fs::symlink_metadata(&path).map_err(|_| "插件资源不存在".to_string())?;
    if !meta.is_file() || meta.file_type().is_symlink() { return Err("插件资源不是普通文件".into()); }
    if meta.len() > MAX_ASSET { return Err("插件资源超过 20 MiB".into()); }
    Ok((path, manifest))
}

fn response(request_uri: &str, app: &tauri::AppHandle) -> tauri::http::Response<Vec<u8>> {
    let url = match url::Url::parse(request_uri) { Ok(url) => url, Err(_) => return failure("插件资源地址无效") };
    let (id, relative) = match target(&url) { Ok(value) => value, Err(message) => return failure(&message) };
    if !manifest::relative_path_ok(&id) { return failure("插件 ID 无效"); }
    let storage = app.state::<crate::storage::Storage>();
    let data_root = storage.data_root_for_backend();
    if relative == "__hcm/sdk.js" {
        return tauri::http::Response::builder()
            .status(200)
            .header("Content-Type", "text/javascript; charset=utf-8")
            .header("Content-Security-Policy", "default-src 'none'; sandbox")
            .header("Cache-Control", "no-store")
            .header("X-Content-Type-Options", "nosniff")
            .body(SDK.as_bytes().to_vec())
            .expect("固定响应头");
    }
    let (path, manifest) = match resolve(&data_root, &id, &relative) { Ok(value) => value, Err(message) => return failure(&message) };
    let policy = csp(&manifest);
    let bytes = match fs::read(&path) { Ok(bytes) => bytes, Err(_) => return failure("无法读取插件资源") };
    let mime = content_type(&path);
    let body = if mime.starts_with("text/html") {
        let html = String::from_utf8_lossy(&bytes);
        let html = inject_sdk(&html, &id);
        html.into_bytes()
    } else { bytes };
    tauri::http::Response::builder()
        .status(200)
        .header("Content-Type", mime)
        .header("Content-Security-Policy", policy)
        .header("Cache-Control", "no-store")
        .header("Referrer-Policy", "no-referrer")
        .header("X-Content-Type-Options", "nosniff")
        .body(body)
        .expect("固定响应头")
}

pub(crate) fn protocol_response(context: tauri::UriSchemeContext<'_, tauri::Wry>, request: tauri::http::Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    let app = context.app_handle().clone();
    let main = context.webview_label() == "main";
    tauri::async_runtime::spawn_blocking(move || {
        let uri = request.uri().to_string();
        let result = if !main || request.method() != tauri::http::Method::GET || !request.body().is_empty() {
            failure("插件资源请求无效")
        } else {
            response(&uri, &app)
        };
        responder.respond(result);
    });
}
