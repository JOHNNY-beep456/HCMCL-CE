//! 插件注册表、安装、启用/禁用、卸载与私有存储。
//! 所有写入都落在应用数据目录的 `plugins/` 下；来源只读，失败只清理本次 staging。

use super::manifest::{self, Manifest, MAX_ARCHIVE_ENTRIES, MAX_ENTRY_BYTES, MAX_PACKAGE_BYTES, MAX_UNCOMPRESSED_BYTES};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{
    collections::BTreeSet,
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, String>;
const REGISTRY: &str = "registry.json";
const STORE_LIMIT: u64 = 512 * 1024;
const KEY_LIMIT: usize = 128;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Record {
    pub id: String,
    pub version: String,
    pub enabled: bool,
    pub installed_at: u64,
    pub source: String,
    pub manifest: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Registry {
    schema_version: u32,
    plugins: Vec<Record>,
}

impl Default for Registry {
    fn default() -> Self { Self { schema_version: 1, plugins: Vec::new() } }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis().min(u64::MAX as u128) as u64
}

fn root() -> PathBuf { PathBuf::from("plugins") }

fn plugins_dir(data_root: &Path) -> PathBuf { data_root.join(root()) }

fn registry_path(data_root: &Path) -> PathBuf { plugins_dir(data_root).join(REGISTRY) }

fn read_registry(data_root: &Path) -> Result<Registry> {
    let path = registry_path(data_root);
    if !path.exists() { return Ok(Registry::default()); }
    let bytes = fs::read(&path).map_err(|_| "无法读取插件注册表".to_string())?;
    if bytes.len() > 4 * 1024 * 1024 { return Err("插件注册表超过大小上限".into()); }
    let mut registry: Registry = serde_json::from_slice(&bytes).map_err(|_| "插件注册表格式无效".to_string())?;
    if registry.schema_version != 1 { return Err("插件注册表版本不受支持".into()); }
    let mut seen = BTreeSet::new();
    registry.plugins.retain(|record| manifest::relative_path_ok(&record.version) && seen.insert(record.id.clone()));
    registry.plugins.sort_by(|left, right| left.id.cmp(&right.id));
    Ok(registry)
}

fn write_registry(data_root: &Path, registry: &Registry) -> Result<()> {
    let path = registry_path(data_root);
    let parent = path.parent().ok_or("插件目录无父目录")?;
    fs::create_dir_all(parent).map_err(|_| "无法创建插件目录".to_string())?;
    let bytes = serde_json::to_vec_pretty(registry).map_err(|_| "插件注册表序列化失败".to_string())?;
    let temp = parent.join(format!(".registry-{}.tmp", uuid::Uuid::new_v4()));
    fs::write(&temp, &bytes).map_err(|_| "无法写入插件注册表临时文件".to_string())?;
    if path.exists() { fs::remove_file(&path).map_err(|_| "无法替换插件注册表".to_string())?; }
    fs::rename(&temp, &path).map_err(|_| { let _ = fs::remove_file(&temp); "无法提交插件注册表".to_string() })
}

fn record_of(record: &Record) -> Value {
    json!({
        "id": record.id,
        "version": record.version,
        "enabled": record.enabled,
        "installedAt": record.installed_at,
        "source": record.source,
        "protected": false,
        "manifest": record.manifest,
    })
}

pub(crate) fn list(data_root: &Path) -> Result<Value> {
    let registry = read_registry(data_root)?;
    Ok(Value::Array(registry.plugins.iter().map(record_of).collect()))
}

pub(crate) fn read(data_root: &Path, id: &str) -> Result<Value> {
    let registry = read_registry(data_root)?;
    registry.plugins.iter().find(|record| record.id == id).map(record_of).ok_or_else(|| "插件未安装".into())
}

fn manifest_of_record(record: &Record) -> Result<Manifest> {
    manifest::parse(&record.manifest).map_err(|errors| errors.join("; "))
}

/// 校验 ZIP 并解包到 staging；返回 manifest 与 staging 路径。
fn extract_staging(data_root: &Path, archive_path: &Path) -> Result<(Manifest, PathBuf)> {
    let meta = fs::symlink_metadata(archive_path).map_err(|_| "插件包不存在".to_string())?;
    if !meta.is_file() || meta.file_type().is_symlink() { return Err("插件包必须是普通文件".into()); }
    if meta.len() > MAX_PACKAGE_BYTES { return Err("插件包超过 20 MiB 限制".into()); }
    let file = File::open(archive_path).map_err(|_| "无法打开插件包".to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| "插件包不是有效 ZIP".to_string())?;
    if archive.len() > MAX_ARCHIVE_ENTRIES { return Err("插件包条目超过上限".into()); }
    let staging = plugins_dir(data_root).join(".staging").join(uuid::Uuid::new_v4().to_string());
    fs::create_dir_all(&staging).map_err(|_| "无法创建插件 staging".to_string())?;
    let result = (|| -> Result<(Manifest, PathBuf)> {
    let mut total = 0u64;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|_| "无法读取插件包条目".to_string())?;
        let name = entry.name().to_owned();
        if !manifest::relative_path_ok(&name) { return Err(format!("插件包包含不安全路径: {name}")); }
        if let Some(mode) = entry.unix_mode() {
            if mode & 0o170000 == 0o120000 { return Err("插件包包含符号链接".into()); }
        }
        let size = entry.size();
        if size > MAX_ENTRY_BYTES { return Err("插件包单文件超过 20 MiB".into()); }
        total = total.checked_add(size).filter(|value| *value <= MAX_UNCOMPRESSED_BYTES).ok_or("插件包解压后超过 64 MiB")?;
        let destination = staging.join(&name);
        if entry.is_dir() {
            fs::create_dir_all(&destination).map_err(|_| "无法创建插件目录".to_string())?;
        } else {
            if let Some(parent) = destination.parent() { fs::create_dir_all(parent).map_err(|_| "无法创建插件目录".to_string())?; }
            let mut out = File::create(&destination).map_err(|_| "无法写入插件文件".to_string())?;
            let mut taken = 0u64;
            let mut buffer = [0u8; 64 * 1024];
            loop {
                let read = entry.read(&mut buffer).map_err(|_| "插件包条目无法解压".to_string())?;
                if read == 0 { break; }
                taken = taken.saturating_add(read as u64);
                if taken > MAX_ENTRY_BYTES { return Err("插件包单文件解压超过上限".into()); }
                out.write_all(&buffer[..read]).map_err(|_| "无法写入插件文件".to_string())?;
            }
            out.sync_all().map_err(|_| "无法提交插件文件".to_string())?;
        }
    }
    let manifest_path = staging.join("plugin.json");
    let bytes = fs::read(&manifest_path).map_err(|_| "插件包根目录缺少 plugin.json".to_string())?;
    if bytes.len() > 256 * 1024 { return Err("plugin.json 超过大小上限".into()); }
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| "plugin.json 不是有效 JSON".to_string())?;
    let parsed = manifest::parse(&value).map_err(|errors| errors.join("; "))?;
    if !staging.join(&parsed.entry.page).is_file() { return Err("插件入口文件不存在".into()); }
    Ok((parsed, staging.clone()))
    })();
    match result {
        Ok(pair) => Ok(pair),
        Err(error) => { let _ = fs::remove_dir_all(&staging); Err(error) }
    }
}

/// 从本地 `.hcmplug` 安装。调用方必须已完成文件选择器授权。
pub(crate) fn install_file(data_root: &Path, archive_path: &Path) -> Result<Value> {
    let (manifest, staging) = extract_staging(data_root, archive_path)?;
    match install_staged(data_root, &manifest, &staging, "file") {
        Ok(value) => Ok(value),
        Err(error) => { let _ = fs::remove_dir_all(&staging); Err(error) }
    }
}

fn install_staged(data_root: &Path, manifest: &Manifest, staging: &Path, source: &str) -> Result<Value> {
    let mut registry = read_registry(data_root)?;
    if registry.plugins.iter().any(|record| record.id == manifest.id) {
        return Err("插件已安装；请先卸载或使用更新".into());
    }
    let target = plugins_dir(data_root).join(&manifest.id).join(&manifest.version);
    if target.exists() { return Err("插件版本目录已存在".into()); }
    if let Some(parent) = target.parent() { fs::create_dir_all(parent).map_err(|_| "无法创建插件版本目录".to_string())?; }
    fs::rename(staging, &target).map_err(|_| "无法提交插件版本目录".to_string())?;
    let manifest_value = serde_json::to_value(manifest).map_err(|_| "插件 manifest 序列化失败".to_string())?;
    let record = Record {
        id: manifest.id.clone(),
        version: manifest.version.clone(),
        enabled: true,
        installed_at: now_ms(),
        source: source.to_owned(),
        manifest: manifest_value,
    };
    registry.plugins.push(record.clone());
    registry.plugins.sort_by(|left, right| left.id.cmp(&right.id));
    if let Err(error) = write_registry(data_root, &registry) {
        let _ = fs::remove_dir_all(&target);
        return Err(error);
    }
    Ok(record_of(&record))
}

pub(crate) fn remove(data_root: &Path, id: &str, keep_data: bool) -> Result<Value> {
    let mut registry = read_registry(data_root)?;
    let Some(index) = registry.plugins.iter().position(|record| record.id == id) else { return Err("插件未安装".into()); };
    registry.plugins.remove(index);
    let dir = plugins_dir(data_root).join(id);
    if dir.exists() { fs::remove_dir_all(&dir).map_err(|_| "无法删除插件目录".to_string())?; }
    if !keep_data { let _ = fs::remove_file(plugins_dir(data_root).join("data").join(format!("{id}.json"))); }
    write_registry(data_root, &registry)?;
    Ok(json!({"removed": id, "keptData": keep_data}))
}

pub(crate) fn set_enabled(data_root: &Path, id: &str, enabled: bool) -> Result<Value> {
    let mut registry = read_registry(data_root)?;
    {
        let record = registry.plugins.iter_mut().find(|record| record.id == id).ok_or("插件未安装")?;
        record.enabled = enabled;
    }
    let updated = registry.plugins.iter().find(|record| record.id == id).cloned().ok_or("插件未安装")?;
    write_registry(data_root, &registry)?;
    Ok(record_of(&updated))
}

pub(crate) fn active_dir(data_root: &Path, id: &str) -> Result<PathBuf> {
    let registry = read_registry(data_root)?;
    let record = registry.plugins.iter().find(|record| record.id == id).ok_or("插件未安装")?;
    if !record.enabled { return Err("插件已禁用".into()); }
    let dir = plugins_dir(data_root).join(&record.id).join(&record.version);
    if !dir.is_dir() { return Err("插件目录不存在".into()); }
    Ok(dir)
}

pub(crate) fn enabled_manifest(data_root: &Path, id: &str) -> Result<Manifest> {
    let registry = read_registry(data_root)?;
    let record = registry.plugins.iter().find(|record| record.id == id).ok_or("插件未安装")?;
    if !record.enabled { return Err("插件已禁用".into()); }
    manifest_of_record(record)
}

fn store_path(data_root: &Path, id: &str) -> PathBuf { plugins_dir(data_root).join("data").join(format!("{id}.json")) }

fn read_store(data_root: &Path, id: &str) -> Result<Map<String, Value>> {
    let path = store_path(data_root, id);
    if !path.exists() { return Ok(Map::new()); }
    let bytes = fs::read(&path).map_err(|_| "无法读取插件数据".to_string())?;
    if bytes.len() as u64 > STORE_LIMIT { return Err("插件数据超过 512 KiB 限制".into()); }
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| "插件数据格式无效".to_string())?;
    value.as_object().cloned().ok_or_else(|| "插件数据必须是对象".into())
}

fn write_store(data_root: &Path, id: &str, data: &Map<String, Value>) -> Result<()> {
    let bytes = serde_json::to_vec(data).map_err(|_| "插件数据序列化失败".to_string())?;
    if bytes.len() as u64 > STORE_LIMIT { return Err("插件数据超过 512 KiB 限制".into()); }
    let path = store_path(data_root, id);
    if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(|_| "无法创建插件数据目录".to_string())?; }
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, bytes).map_err(|_| "无法写入插件数据".to_string())?;
    if path.exists() { fs::remove_file(&path).map_err(|_| "无法替换插件数据".to_string())?; }
    fs::rename(temp, path).map_err(|_| "无法提交插件数据".to_string())
}

fn key_ok(key: &str) -> bool { !key.is_empty() && key.len() <= KEY_LIMIT && !key.chars().any(char::is_control) }

pub(crate) fn store_get(data_root: &Path, id: &str, key: &str) -> Result<Value> {
    if !key_ok(key) { return Err("插件数据键无效".into()); }
    Ok(read_store(data_root, id)?.get(key).cloned().unwrap_or(Value::Null))
}

pub(crate) fn store_set(data_root: &Path, id: &str, key: &str, value: Value) -> Result<()> {
    if !key_ok(key) { return Err("插件数据键无效".into()); }
    let mut data = read_store(data_root, id)?;
    data.insert(key.to_owned(), value);
    write_store(data_root, id, &data)
}

pub(crate) fn store_remove(data_root: &Path, id: &str, key: &str) -> Result<()> {
    if !key_ok(key) { return Err("插件数据键无效".into()); }
    let mut data = read_store(data_root, id)?;
    data.remove(key);
    write_store(data_root, id, &data)
}

pub(crate) fn cleanup_staging(data_root: &Path) {
    let _ = fs::remove_dir_all(plugins_dir(data_root).join(".staging"));
    let _ = fs::remove_dir_all(plugins_dir(data_root).join(".trash"));
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::write::FileOptions;

    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("hcmcl-ce-plugins-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&path).unwrap();
            Self(fs::canonicalize(path).unwrap())
        }
    }
    impl Drop for Temp { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    fn manifest_json(id: &str, version: &str) -> Value {
        json!({
            "schemaVersion": 1, "id": id, "name": "Fixture", "version": version,
            "apiVersion": 1, "description": "fixture", "author": {"name": "fixture"},
            "license": "GPL-3.0-or-later", "entry": {"type": "web", "page": "dist/index.html"},
            "contributes": {"pages": [{"id": "fixture", "titleKey": "page.title", "entry": "dist/index.html"}]},
            "permissions": ["storage:own"]
        })
    }

    fn archive(path: &Path, entries: &[(&str, &[u8], bool)]) {
        let file = File::create(path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        for (name, bytes, symlink) in entries {
            let mut options = FileOptions::default();
            if *symlink { options = options.unix_permissions(0o120777); } else { options = options.unix_permissions(0o644); }
            zip.start_file(*name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
    }

    #[test]
    fn installs_lists_toggles_stores_and_removes() {
        let temp = Temp::new();
        let package = temp.0.join("fixture.hcmplug");
        let manifest = serde_json::to_vec(&manifest_json("org.example.fixture", "1.0.0")).unwrap();
        archive(&package, &[
            ("plugin.json", &manifest, false),
            ("dist/index.html", b"<html><body>fixture</body></html>", false),
        ]);
        let installed = install_file(&temp.0, &package).unwrap();
        assert_eq!(installed["id"], "org.example.fixture");
        assert_eq!(list(&temp.0).unwrap().as_array().unwrap().len(), 1);
        assert!(active_dir(&temp.0, "org.example.fixture").unwrap().is_dir());
        assert!(install_file(&temp.0, &package).is_err());
        set_enabled(&temp.0, "org.example.fixture", false).unwrap();
        assert!(active_dir(&temp.0, "org.example.fixture").is_err());
        store_set(&temp.0, "org.example.fixture", "greeting", json!("hi")).unwrap();
        assert_eq!(store_get(&temp.0, "org.example.fixture", "greeting").unwrap(), json!("hi"));
        store_remove(&temp.0, "org.example.fixture", "greeting").unwrap();
        remove(&temp.0, "org.example.fixture", false).unwrap();
        assert!(list(&temp.0).unwrap().as_array().unwrap().is_empty());
    }

    #[test]
    fn rejects_zip_slip_symlinks_and_missing_entry() {
        let temp = Temp::new();
        let manifest = serde_json::to_vec(&manifest_json("org.example.fixture", "1.0.0")).unwrap();
        let slip = temp.0.join("slip.hcmplug");
        archive(&slip, &[("plugin.json", &manifest, false), ("../escape.txt", b"x", false)]);
        assert!(install_file(&temp.0, &slip).is_err());
        let link = temp.0.join("link.hcmplug");
        {
            let file = File::create(&link).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            zip.start_file("plugin.json", FileOptions::default()).unwrap();
            zip.write_all(&manifest).unwrap();
            zip.add_symlink("dist/link", "index.html", FileOptions::default()).unwrap();
            zip.finish().unwrap();
        }
        assert!(install_file(&temp.0, &link).is_err());
        let missing = temp.0.join("missing.hcmplug");
        archive(&missing, &[("plugin.json", &manifest, false)]);
        assert!(install_file(&temp.0, &missing).is_err());
    }
}
