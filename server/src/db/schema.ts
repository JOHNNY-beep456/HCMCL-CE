/**
 * SQLite schema。服务端只依赖 Node 内置 `node:sqlite`，避免原生扩展编译；
 * 表结构在启动时幂等创建，后续变更需追加迁移语句。
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, github_id INTEGER NOT NULL, login TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_github_id ON users(github_id);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS plugins (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '',
  description_md TEXT NOT NULL DEFAULT '', license TEXT NOT NULL, repository TEXT NOT NULL DEFAULT '',
  homepage TEXT NOT NULL DEFAULT '', tags_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS plugins_owner ON plugins(owner_id);
CREATE INDEX IF NOT EXISTS plugins_status ON plugins(status);
CREATE TABLE IF NOT EXISTS plugin_versions (
  id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, version TEXT NOT NULL, manifest_json TEXT NOT NULL,
  artifact_path TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  review_notes TEXT NOT NULL DEFAULT '', submitted_at INTEGER, published_at INTEGER, downloads INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS plugin_versions_unique ON plugin_versions(plugin_id, version);
CREATE INDEX IF NOT EXISTS plugin_versions_status ON plugin_versions(status);
CREATE TABLE IF NOT EXISTS plugin_reviews (
  id TEXT PRIMARY KEY, version_id TEXT NOT NULL, reviewer_id TEXT NOT NULL, decision TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL DEFAULT '', action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '', detail_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS plugin_reports (
  id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, reporter_id TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
`
