//! SQLite persistence (single host writer) and content-addressed blob store.
use crate::error::{HostError, Result};
use crate::util::{now_utc, sha256_bytes};
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};

const MIGRATIONS: &[(i64, &str)] = &[(1, r#"
CREATE TABLE assets(
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  decoder_policy TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT,
  format TEXT,
  file_bytes INTEGER NOT NULL CHECK(file_bytes >= 0),
  source_rate INTEGER,
  channels INTEGER,
  decoded_frames INTEGER CHECK(decoded_frames IS NULL OR decoded_frames >= 0),
  status TEXT NOT NULL CHECK(status IN ('new','analyzing','ready','failed','missing')),
  error TEXT,
  rights_purpose TEXT NOT NULL DEFAULT 'personal_preparation',
  created_at TEXT NOT NULL,
  UNIQUE(sha256, decoder_policy)
);
CREATE TABLE asset_locations(
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  path TEXT NOT NULL UNIQUE,
  last_seen TEXT NOT NULL,
  available INTEGER NOT NULL CHECK(available IN (0,1))
);
CREATE INDEX idx_locations_asset ON asset_locations(asset_id);
CREATE TABLE grid_revisions(
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES grid_revisions(id),
  status TEXT NOT NULL CHECK(status IN ('estimated','user_verified','unknown')),
  method TEXT NOT NULL,
  bpm REAL, frames_per_beat REAL, first_beat_frame REAL, bar_phase INTEGER,
  confidence REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  beats_json TEXT NOT NULL,
  beat_in_bar_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_grid_asset ON grid_revisions(asset_id);
CREATE TABLE analysis_revisions(
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  grid_id TEXT REFERENCES grid_revisions(id),
  analyzer TEXT NOT NULL,
  config TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  waveform_blob TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_analysis_asset ON analysis_revisions(asset_id);
CREATE TABLE asset_heads(
  asset_id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  current_grid_id TEXT REFERENCES grid_revisions(id),
  current_analysis_id TEXT REFERENCES analysis_revisions(id)
);
CREATE TABLE cues(
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  analysis_id TEXT REFERENCES analysis_revisions(id) ON DELETE CASCADE,
  grid_id TEXT REFERENCES grid_revisions(id),
  source_frame REAL NOT NULL CHECK(source_frame >= 0),
  role TEXT NOT NULL,
  label TEXT,
  score REAL,
  origin TEXT NOT NULL CHECK(origin IN ('algorithm','user')),
  protected INTEGER NOT NULL CHECK(protected IN (0,1)),
  hotcue_slot INTEGER CHECK(hotcue_slot IS NULL OR (hotcue_slot >= 0 AND hotcue_slot < 8)),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_cues_asset ON cues(asset_id);
CREATE TABLE passages(
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL REFERENCES analysis_revisions(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  grid_id TEXT REFERENCES grid_revisions(id),
  start_frame REAL NOT NULL, end_frame REAL NOT NULL,
  start_bar INTEGER NOT NULL, end_bar INTEGER NOT NULL,
  manifest_json TEXT NOT NULL,
  CHECK(start_frame >= 0 AND start_frame < end_frame)
);
CREATE INDEX idx_passages_asset ON passages(asset_id);
CREATE TABLE crates(id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE crate_members(
  crate_id TEXT NOT NULL REFERENCES crates(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  order_key INTEGER NOT NULL,
  PRIMARY KEY(crate_id, asset_id)
);
CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, head_revision_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE project_revisions(
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES project_revisions(id),
  snapshot_json TEXT NOT NULL,
  snapshot_hash TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  author TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_rev_project ON project_revisions(project_id);
CREATE TABLE jobs(
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  target_id TEXT,
  state TEXT NOT NULL CHECK(state IN ('queued','running','ready','failed','cancelled','stale')),
  attempt INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_jobs_state ON jobs(state);
CREATE TABLE settings(key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
CREATE TABLE preference_observations(
  id TEXT PRIMARY KEY,
  context_json TEXT NOT NULL,
  choice_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
"#)];

pub struct Db {
    pub conn: Connection,
    pub root: PathBuf,
}

impl Db {
    pub fn open(root: &Path) -> Result<Db> {
        std::fs::create_dir_all(root.join("blobs"))?;
        let conn = Connection::open(root.join("library.sqlite"))?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;")?;
        let db = Db { conn, root: root.to_path_buf() };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<()> {
        self.conn.execute_batch("CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL, migration_hash TEXT NOT NULL);")?;
        let current: i64 = self.conn.query_row("SELECT COALESCE(MAX(version),0) FROM schema_migrations", [], |r| r.get(0))?;
        for (v, sql) in MIGRATIONS {
            if *v <= current { continue; }
            let tx = self.conn.unchecked_transaction()?;
            tx.execute_batch(sql)?;
            tx.execute("INSERT INTO schema_migrations(version, applied_at, migration_hash) VALUES (?1, ?2, ?3)",
                       params![v, now_utc(), sha256_bytes(sql.as_bytes())])?;
            tx.commit()?;
        }
        Ok(())
    }

    pub fn sqlite_version(&self) -> String {
        rusqlite::version().to_string()
    }

    /// Atomically store bytes in the content-addressed blob store; returns sha256.
    pub fn put_blob(&self, bytes: &[u8]) -> Result<String> {
        let h = sha256_bytes(bytes);
        let dir = self.root.join("blobs").join(&h[..2]);
        std::fs::create_dir_all(&dir)?;
        let path = dir.join(&h);
        if !path.exists() {
            let tmp = dir.join(format!("{h}.part"));
            std::fs::write(&tmp, bytes)?;
            std::fs::rename(&tmp, &path)?;
        }
        Ok(h)
    }

    pub fn get_blob(&self, hash: &str) -> Result<Vec<u8>> {
        if hash.len() != 64 || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(HostError::invalid("bad blob hash"));
        }
        let bytes = std::fs::read(self.root.join("blobs").join(&hash[..2]).join(hash))?;
        if sha256_bytes(&bytes) != hash {
            return Err(HostError::new("integrity", "blob checksum mismatch"));
        }
        Ok(bytes)
    }

    pub fn setting(&self, key: &str) -> Option<serde_json::Value> {
        self.conn
            .query_row("SELECT value_json FROM settings WHERE key=?1", [key], |r| r.get::<_, String>(0))
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
    }

    pub fn set_setting(&self, key: &str, v: &serde_json::Value) -> Result<()> {
        self.conn.execute("INSERT INTO settings(key, value_json) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json",
                          params![key, v.to_string()])?;
        Ok(())
    }

    /// Online backup to a user-chosen file (SQLite backup API; blobs listed in manifest).
    pub fn backup_to(&self, dest: &Path) -> Result<()> {
        let mut out = Connection::open(dest)?;
        let b = rusqlite::backup::Backup::new(&self.conn, &mut out)?;
        b.run_to_completion(256, std::time::Duration::from_millis(5), None)?;
        Ok(())
    }
}
