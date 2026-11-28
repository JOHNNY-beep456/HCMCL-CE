//! 插件市场客户端。只访问固定的 CE 服务端端点，不接受调用方任意 URL；
//! 下载内容先落 staging，校验大小与 SHA-256 后才交给安装器。

use super::{manifest, registry};
use serde_json::Value;
use sha2::{Digest as _, Sha256};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::Manager;

type Result<T> = std::result::Result<T, String>;
const MAX_JSON: u64 = 2 * 1024 * 1024;
const MAX_PACKAGE: u64 = manifest::MAX_PACKAGE_BYTES;

fn base(settings: &Value) -> Result<url::Url> {
    let raw = settings.get("pluginMarketUrl").and_then(Value::as_str).filter(|value| !value.trim().is_empty())
        .unwrap_or(match option_env!("CE_SERVER_BASE") { Some(value) => value, None => "https://ce.example.invalid" });
    let url = url::Url::parse(raw.trim()).map_err(|_| "插件市场地址无效".to_string())?;
    let host = url.host_str().ok_or("插件市场地址缺少主机名")?;
    let loopback = host.eq_ignore_ascii_case("localhost") || host.parse::<std::net::IpAddr>().map(|ip| ip.is_loopback()).unwrap_or(false);
    if url.scheme() != "https" && !(url.scheme() == "http" && loopback) { return Err("插件市场只允许 HTTPS".into()); }
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() { return Err("插件市场地址无效".into()); }
    Ok(url)
}

fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .use_rustls_tls()
        .timeout(Duration::from_secs(30))
        .connect_timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("HCMCL-CE/0.1")
        .build()
        .map_err(|_| "无法初始化插件市场客户端".to_string())
}

fn endpoint(settings: &Value, path: &str) -> Result<url::Url> {
    let mut url = base(settings)?;
    if !path.starts_with('/') { return Err("插件市场路径无效".into()); }
    url.set_path(path);
    Ok(url)
}

async fn get_json(url: url::Url) -> Result<Value> {
    let response = client()?.get(url).send().await.map_err(|_| "插件市场请求失败".to_string())?;
    if !response.status().is_success() { return Err(format!("插件市场返回 {}", response.status().as_u16())); }
    if response.content_length().unwrap_or(0) > MAX_JSON { return Err("插件市场响应超过大小上限".into()); }
    let bytes = response.bytes().await.map_err(|_| "无法读取插件市场响应".to_string())?;
    if bytes.len() as u64 > MAX_JSON { return Err("插件市场响应超过大小上限".into()); }
    serde_json::from_slice(&bytes).map_err(|_| "插件市场响应不是有效 JSON".to_string())
}

pub(crate) async fn list(settings: &Value, query: &str, page: u32) -> Result<Value> {
    let mut url = endpoint(settings, "/api/v1/market/plugins")?;
    {
        let mut pairs = url.query_pairs_mut();
        if !query.trim().is_empty() { pairs.append_pair("query", query.trim()); }
        pairs.append_pair("page", &page.max(1).to_string());
    }
    get_json(url).await
}

pub(crate) async fn detail(settings: &Value, id: &str) -> Result<Value> {
    if !manifest::relative_path_ok(id) || id.contains('/') { return Err("插件 ID 无效".into()); }
    get_json(endpoint(settings, &format!("/api/v1/market/plugins/{id}"))?).await
}

fn find_version<'a>(detail: &'a Value, version: &str) -> Option<&'a Value> {
    detail.get("versions")?.as_array()?.iter().find(|item| item.get("version").and_then(Value::as_str) == Some(version))
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect()
}

/// 下载并安装市场插件。`version` 为空时取详情里的最新版本。
pub(crate) async fn install(app: &tauri::AppHandle, settings: &Value, id: &str, version: &str) -> Result<Value> {
    let detail = detail(settings, id).await?;
    let version = if version.is_empty() {
        detail.get("latestVersion").and_then(Value::as_str)
            .or_else(|| detail.get("versions").and_then(Value::as_array).and_then(|items| items.first()).and_then(|item| item.get("version")).and_then(Value::as_str))
            .ok_or("市场插件没有可安装版本")?
    } else { version };
    let entry = find_version(&detail, version).ok_or("市场插件版本不存在")?;
    let expected = entry.get("sha256").and_then(Value::as_str).filter(|value| value.len() == 64).ok_or("市场插件缺少校验值")?.to_owned();
    let path = entry.get("download").and_then(Value::as_str).ok_or("市场插件缺少下载路径")?;
    if !path.starts_with("/api/v1/market/") || path.contains("..") { return Err("市场下载路径无效".into()); }
    let url = endpoint(settings, path)?;
    let response = client()?.get(url).send().await.map_err(|_| "插件下载失败".to_string())?;
    if !response.status().is_success() { return Err(format!("插件下载返回 {}", response.status().as_u16())); }
    if response.content_length().unwrap_or(0) > MAX_PACKAGE { return Err("插件包超过 20 MiB 限制".into()); }
    let bytes = response.bytes().await.map_err(|_| "无法读取插件下载内容".to_string())?;
    if bytes.len() as u64 > MAX_PACKAGE { return Err("插件包超过 20 MiB 限制".into()); }
    if sha256_hex(&bytes) != expected.to_ascii_lowercase() { return Err("插件包 SHA-256 校验失败".into()); }
    let storage = app.state::<crate::storage::Storage>();
    let data_root = storage.data_root_for_backend();
    let package: PathBuf = data_root.join("plugins").join(".staging").join(format!("{id}-{version}.hcmplug"));
    if let Some(parent) = package.parent() { std::fs::create_dir_all(parent).map_err(|_| "无法创建插件 staging".to_string())?; }
    std::fs::write(&package, &bytes).map_err(|_| "无法写入插件包".to_string())?;
    let result = registry::install_file(&data_root, &package);
    let _ = std::fs::remove_file(&package);
    let installed = result?;
    Ok(installed)
}

/// 计算本地安装的更新：只返回市场里确实存在且版本不同的项。
pub(crate) async fn updates(app: &tauri::AppHandle, settings: &Value) -> Result<Value> {
    let storage = app.state::<crate::storage::Storage>();
    let data_root = storage.data_root_for_backend();
    let installed = registry::list(&data_root)?;
    let mut out = Vec::new();
    for record in installed.as_array().cloned().unwrap_or_default() {
        let id = record.get("id").and_then(Value::as_str).unwrap_or("");
        let current = record.get("version").and_then(Value::as_str).unwrap_or("");
        if id.is_empty() { continue; }
        if let Ok(detail) = detail(settings, id).await {
            if let Some(latest) = detail.get("latestVersion").and_then(Value::as_str) {
                if latest != current { out.push(serde_json::json!({"id": id, "current": current, "latest": latest})); }
            }
        }
    }
    Ok(Value::Array(out))
}

/// 仅测试使用：验证下载哈希计算。
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_and_rejects_insecure_market_urls() {
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        let ok = serde_json::json!({"pluginMarketUrl": "https://ce.example.org"});
        assert!(base(&ok).is_ok());
        let loopback = serde_json::json!({"pluginMarketUrl": "http://127.0.0.1:8787"});
        assert!(base(&loopback).is_ok());
        for value in ["http://example.org", "https://user:pass@example.org", "file:///etc/passwd"] {
            assert!(base(&serde_json::json!({"pluginMarketUrl": value})).is_err(), "{value}");
        }
    }
}
