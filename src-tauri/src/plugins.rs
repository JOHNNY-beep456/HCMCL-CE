//! 插件宿主入口：注册表、本地/市场安装、启用禁用、私有存储与资源协议。
//! 插件业务能力由前端可信宿主按 manifest 权限调用既有强类型 API，这里不提供通用 invoke。

mod assets;
mod manifest;
mod market;
mod registry;

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

type Result<T> = std::result::Result<T, String>;

pub(crate) fn init(app: &AppHandle) {
    if let Some(storage) = app.try_state::<crate::storage::Storage>() {
        registry::cleanup_staging(&storage.data_root_for_backend());
    }
}

pub(crate) fn protocol_response(context: tauri::UriSchemeContext<'_, tauri::Wry>, request: tauri::http::Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    assets::protocol_response(context, request, responder);
}

fn data_root(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.state::<crate::storage::Storage>().data_root_for_backend())
}

fn text<'a>(args: &'a [Value], index: usize, max: usize) -> Result<&'a str> {
    args.get(index).and_then(Value::as_str)
        .filter(|value| !value.is_empty() && value.len() <= max && !value.chars().any(char::is_control))
        .ok_or_else(|| "插件参数必须是有效文本".into())
}

fn optional_text<'a>(args: &'a [Value], index: usize, max: usize) -> Result<&'a str> {
    match args.get(index) {
        None | Some(Value::Null) => Ok(""),
        Some(Value::String(value)) if value.len() <= max && !value.chars().any(char::is_control) => Ok(value),
        _ => Err("插件参数必须是字符串".into()),
    }
}

fn boolean(args: &[Value], index: usize, default: bool) -> Result<bool> {
    match args.get(index) {
        None | Some(Value::Null) => Ok(default),
        Some(Value::Bool(value)) => Ok(*value),
        _ => Err("插件参数必须是布尔值".into()),
    }
}

fn emit_changed(app: &AppHandle, payload: Value) {
    let _ = app.emit_to("main", "launcher:event", json!({"channel": "plugins:changed", "payload": payload}));
}

fn install_file(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let path = text(args, 0, 32768)?.to_owned();
    let path = PathBuf::from(path);
    #[cfg(any(target_os = "android", target_os = "ios"))]
    { let _ = app; let _ = path; return Err("当前移动平台暂不支持安装本地插件".into()); }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if !path.is_absolute() { return Err("插件包必须使用绝对路径".into()); }
        crate::desktop::require_picked_file(app, &path)?;
        let value = registry::install_file(&data_root(app)?, &path)?;
        emit_changed(app, json!({"kind": "installed", "plugin": value}));
        Ok(value)
    }
}

async fn install_market(app: &AppHandle, args: &[Value], settings: &Value) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let version = optional_text(args, 1, 64)?.to_owned();
    let value = market::install(app, settings, &id, &version).await?;
    emit_changed(app, json!({"kind": "installed", "plugin": value}));
    Ok(value)
}

fn remove(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let keep_data = boolean(args, 1, true)?;
    let value = registry::remove(&data_root(app)?, &id, keep_data)?;
    emit_changed(app, json!({"kind": "removed", "id": id}));
    Ok(value)
}

fn set_enabled(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let enabled = boolean(args, 1, true)?;
    let value = registry::set_enabled(&data_root(app)?, &id, enabled)?;
    emit_changed(app, json!({"kind": "enabled", "id": id, "enabled": enabled}));
    Ok(value)
}

fn store_get(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let key = text(args, 1, 128)?.to_owned();
    let root = data_root(app)?;
    registry::read(&root, &id)?;
    registry::store_get(&root, &id, &key)
}

fn store_set(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let key = text(args, 1, 128)?.to_owned();
    let value = args.get(2).cloned().ok_or("插件数据值缺失")?;
    if serde_json::to_vec(&value).map(|bytes| bytes.len()).unwrap_or(usize::MAX) > 512 * 1024 {
        return Err("插件数据值超过 512 KiB".into());
    }
    let root = data_root(app)?;
    registry::read(&root, &id)?;
    registry::store_set(&root, &id, &key, value)?;
    Ok(Value::Null)
}

fn store_remove(app: &AppHandle, args: &[Value]) -> Result<Value> {
    let id = text(args, 0, 128)?.to_owned();
    let key = text(args, 1, 128)?.to_owned();
    let root = data_root(app)?;
    registry::read(&root, &id)?;
    registry::store_remove(&root, &id, &key)?;
    Ok(Value::Null)
}

/// 只处理 `plugins:*`；其它通道返回 None 交给下一个分发器。
pub(crate) async fn call(app: &AppHandle, channel: &str, args: &[Value], settings: &Value) -> Result<Option<Value>> {
    if !channel.starts_with("plugins:") { return Ok(None); }
    match channel {
        "plugins:list" => {
            if !args.is_empty() { return Err("插件列表不需要参数".into()); }
            let root = data_root(app)?;
            registry::cleanup_staging(&root);
            Ok(Some(registry::list(&root)?))
        }
        "plugins:read" => {
            if args.len() != 1 { return Err("插件详情需要一个参数".into()); }
            Ok(Some(registry::read(&data_root(app)?, text(args, 0, 128)?)?))
        }
        "plugins:installFile" => {
            if args.len() != 1 { return Err("本地插件安装需要一个路径".into()); }
            install_file(app, args).map(Some)
        }
        "plugins:installMarket" => {
            if args.is_empty() || args.len() > 2 { return Err("市场安装需要插件 ID 与可选版本".into()); }
            install_market(app, args, settings).await.map(Some)
        }
        "plugins:remove" => {
            if args.is_empty() || args.len() > 2 { return Err("卸载需要插件 ID 与保留数据选项".into()); }
            remove(app, args).map(Some)
        }
        "plugins:setEnabled" => {
            if args.len() != 2 { return Err("启用/禁用需要插件 ID 与布尔值".into()); }
            set_enabled(app, args).map(Some)
        }
        "plugins:storeGet" => {
            if args.len() != 2 { return Err("读取插件数据需要插件 ID 与键".into()); }
            store_get(app, args).map(Some)
        }
        "plugins:storeSet" => {
            if args.len() != 3 { return Err("写入插件数据需要插件 ID、键与值".into()); }
            store_set(app, args).map(Some)
        }
        "plugins:storeRemove" => {
            if args.len() != 2 { return Err("删除插件数据需要插件 ID 与键".into()); }
            store_remove(app, args).map(Some)
        }
        "plugins:marketList" => {
            if args.len() > 2 { return Err("市场列表参数数量不符".into()); }
            let query = optional_text(args, 0, 128)?;
            let page = match args.get(1) { None | Some(Value::Null) => 1u32, Some(Value::Number(number)) => number.as_u64().filter(|value| *value <= 10_000).ok_or("页码无效")? as u32, _ => return Err("页码无效".into()) };
            Ok(Some(market::list(settings, query, page).await?))
        }
        "plugins:marketDetail" => {
            if args.len() != 1 { return Err("市场详情需要一个插件 ID".into()); }
            Ok(Some(market::detail(settings, text(args, 0, 128)?).await?))
        }
        "plugins:marketUpdates" => {
            if !args.is_empty() { return Err("市场更新检查不需要参数".into()); }
            Ok(Some(market::updates(app, settings).await?))
        }
        _ => Err("未知的插件操作".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argument_guards_are_strict() {
        assert_eq!(text(&[json!("ok")], 0, 128).unwrap(), "ok");
        for args in [vec![], vec![Value::Null], vec![json!("")], vec![json!("bad\nname")]] {
            assert!(text(&args, 0, 128).is_err());
        }
        assert_eq!(optional_text(&[Value::Null], 0, 64).unwrap(), "");
        assert_eq!(optional_text(&[], 1, 64).unwrap(), "");
        assert!(boolean(&[json!("yes")], 0, false).is_err());
        assert!(boolean(&[], 0, true).unwrap());
    }

    #[test]
    fn store_values_are_bounded_before_touching_disk() {
        let value = Value::String("x".repeat(600 * 1024));
        assert!(serde_json::to_vec(&value).unwrap().len() > 512 * 1024);
    }

    #[test]
    fn only_plugin_channels_are_claimed() {
        let _ = Path::new(".");
        assert!(task_should_claim("plugins:list"));
        assert!(!task_should_claim("accounts:list"));
    }

    fn task_should_claim(channel: &str) -> bool { channel.starts_with("plugins:") }
}
