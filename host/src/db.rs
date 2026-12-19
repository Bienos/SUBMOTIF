//! SQLite persistence (single host writer) and content-addressed blob store.
use crate::error::{HostError, Result};
use crate::util::{now_utc, sha256_bytes};
use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};

/// Every table a 0.x beta library may lack, whichever branch built it (all IF NOT EXISTS; see migrations 8, 10, 11).
macro_rules! catch_up { () => { r#"
CREATE TABLE IF NOT EXISTS asset_licences(
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  item_id TEXT NOT NULL,
  page_url TEXT NOT NULL,
  download_url TEXT NOT NULL,
  title TEXT NOT NULL,
  creator TEXT NOT NULL,
  licence TEXT NOT NULL CHECK(licence IN ('cc0','pd','cc-by','cc-by-sa')),
  licence_url TEXT NOT NULL,
  licence_label TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  PRIMARY KEY(asset_id, provider, item_id)
);
CREATE TABLE IF NOT EXISTS transfer_trials(
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  advance_beats INTEGER NOT NULL CHECK(advance_beats IN (4,8)),
  kind TEXT NOT NULL CHECK(kind IN ('exposure','repeat')),
  answer TEXT,
  correct INTEGER CHECK(correct IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS drum_marks(
  id TEXT PRIMARY KEY,
  asset_sha256 TEXT NOT NULL,
  grid_id TEXT NOT NULL,
  start_frame INTEGER NOT NULL,
  end_frame INTEGER NOT NULL CHECK(end_frame > start_frame),
  label TEXT NOT NULL CHECK(label IN ('kick','no_kick','clap','hat','bass_only')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS drum_marks_asset ON drum_marks(asset_sha256, grid_id);
CREATE TABLE IF NOT EXISTS music_jobs(
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  brief_json TEXT NOT NULL,
  prompt TEXT NOT NULL,
  digest TEXT NOT NULL,
  price_usd REAL NOT NULL CHECK(price_usd >= 0),
  status TEXT NOT NULL CHECK(status IN ('queued','running','succeeded','failed','blocked','unknown_submission','discarded')),
  billed TEXT NOT NULL CHECK(billed IN ('no','yes','unknown')),
  error TEXT,
  provider_id TEXT,
  plan_text TEXT,
  wav_sha256 TEXT,
  wav_info_json TEXT,
  asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  project_id TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  editable INTEGER NOT NULL DEFAULT 0 CHECK(editable IN (0,1)),
  parent_id TEXT REFERENCES music_jobs(id),
  instruction TEXT
);
CREATE INDEX IF NOT EXISTS music_jobs_created ON music_jobs(created_at);
"# } }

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
"#), (2, r#"
CREATE TABLE external_metadata(
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('hypothesis','confirmed','rejected')),
  confidence REAL NOT NULL,
  data_json TEXT NOT NULL,
  licence TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  UNIQUE(asset_id, provider, external_id)
);
CREATE INDEX external_metadata_asset ON external_metadata(asset_id);
"#), (3, r#"
CREATE TABLE derived_assets(
  asset_id TEXT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  source_asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  generator TEXT NOT NULL,
  generator_revision TEXT NOT NULL,
  research_only INTEGER NOT NULL CHECK(research_only IN (0,1)),
  manifest_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK(asset_id <> source_asset_id)
);
CREATE INDEX derived_assets_source ON derived_assets(source_asset_id);
"#), (4, r#"
ALTER TABLE cues ADD COLUMN loop_end_frame REAL CHECK(loop_end_frame IS NULL OR loop_end_frame > source_frame);
"#), (5, r#"
ALTER TABLE cues ADD COLUMN active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1));
"#), (6, r#"
CREATE TABLE IF NOT EXISTS asset_licences(
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  item_id TEXT NOT NULL,
  page_url TEXT NOT NULL,
  download_url TEXT NOT NULL,
  title TEXT NOT NULL,
  creator TEXT NOT NULL,
  licence TEXT NOT NULL CHECK(licence IN ('cc0','pd','cc-by','cc-by-sa')),
  licence_url TEXT NOT NULL,
  licence_label TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  PRIMARY KEY(asset_id, provider, item_id)
);
"#), (7, r#"
CREATE TABLE IF NOT EXISTS transfer_trials(
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  advance_beats INTEGER NOT NULL CHECK(advance_beats IN (4,8)),
  kind TEXT NOT NULL CHECK(kind IN ('exposure','repeat')),
  answer TEXT,
  correct INTEGER CHECK(correct IN (0,1)),
  created_at TEXT NOT NULL
);
"#), (8, r#"
-- branches of the 0.x betas numbered different tables 6 and 7; this brings any of their libraries to the same schema
CREATE TABLE IF NOT EXISTS asset_licences(
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  item_id TEXT NOT NULL,
  page_url TEXT NOT NULL,
  download_url TEXT NOT NULL,
  title TEXT NOT NULL,
  creator TEXT NOT NULL,
  licence TEXT NOT NULL CHECK(licence IN ('cc0','pd','cc-by','cc-by-sa')),
  licence_url TEXT NOT NULL,
  licence_label TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  PRIMARY KEY(asset_id, provider, item_id)
);
CREATE TABLE IF NOT EXISTS transfer_trials(
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  advance_beats INTEGER NOT NULL CHECK(advance_beats IN (4,8)),
  kind TEXT NOT NULL CHECK(kind IN ('exposure','repeat')),
  answer TEXT,
  correct INTEGER CHECK(correct IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS drum_marks(
  id TEXT PRIMARY KEY,
  asset_sha256 TEXT NOT NULL,
  grid_id TEXT NOT NULL,
  start_frame INTEGER NOT NULL,
  end_frame INTEGER NOT NULL CHECK(end_frame > start_frame),
  label TEXT NOT NULL CHECK(label IN ('kick','no_kick','clap','hat','bass_only')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS drum_marks_asset ON drum_marks(asset_sha256, grid_id);
"#), (9, r#"
CREATE TABLE IF NOT EXISTS drum_marks(
  id TEXT PRIMARY KEY,
  asset_sha256 TEXT NOT NULL,
  grid_id TEXT NOT NULL,
  start_frame INTEGER NOT NULL,
  end_frame INTEGER NOT NULL CHECK(end_frame > start_frame),
  label TEXT NOT NULL CHECK(label IN ('kick','no_kick','clap','hat','bass_only')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS drum_marks_asset ON drum_marks(asset_sha256, grid_id);
"#), (10, concat!(r#"
-- the Talk line of the 0.x betas numbered 6-9 differently (6 transfer_trials, 7-8 music_jobs, 9 drum_marks);
-- this and the column check in migrate() bring a library from either line to the same schema
"#, catch_up!())), (11, concat!(r#"
-- the Talk line used 10 for groove_takes; libraries from either line get every table
CREATE TABLE IF NOT EXISTS groove_takes(
  id TEXT PRIMARY KEY,
  project_id TEXT,
  parent_id TEXT REFERENCES groove_takes(id),
  name TEXT NOT NULL,
  groove_json TEXT NOT NULL,
  pins_json TEXT NOT NULL,
  change TEXT NOT NULL,
  generator TEXT NOT NULL,
  audio_sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS groove_takes_project ON groove_takes(project_id, created_at);
"#, catch_up!()))];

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
        let latest = MIGRATIONS.iter().map(|m| m.0).max().unwrap_or(0);
        // Downgrade protection: an older app never writes to a library created by a newer one.
        if current > latest {
            return Err(HostError::new("unsupported", format!("this library was written by a newer SUBMOTIF (schema {current} > {latest}); install the newer version or restore a backup")));
        }
        // Upgrade safety: keep a copy of the library before changing its schema.
        if current > 0 && current < latest {
            std::fs::create_dir_all(self.root.join("backups"))?;
            self.backup_to(&self.root.join("backups").join(format!("pre-migrate-v{current}-{}.sqlite", &crate::util::new_id()[..8])))?;
        }
        for (v, sql) in MIGRATIONS {
            if *v <= current { continue; }
            let tx = self.conn.unchecked_transaction()?;
            tx.execute_batch(sql)?;
            tx.execute("INSERT INTO schema_migrations(version, applied_at, migration_hash) VALUES (?1, ?2, ?3)",
                       params![v, now_utc(), sha256_bytes(sql.as_bytes())])?;
            tx.commit()?;
        }
        // a Talk-line beta library at schema 7 has music_jobs without the columns its migration 8 added
        for (col, ddl) in [("editable", "editable INTEGER NOT NULL DEFAULT 0 CHECK(editable IN (0,1))"), ("parent_id", "parent_id TEXT REFERENCES music_jobs(id)"), ("instruction", "instruction TEXT")] {
            let has: bool = self.conn.query_row("SELECT COUNT(*) FROM pragma_table_info('music_jobs') WHERE name = ?1", [col], |r| r.get::<_, i64>(0))? > 0;
            if !has { self.conn.execute_batch(&format!("ALTER TABLE music_jobs ADD COLUMN {ddl};"))?; }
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

    fn schema_version(conn: &Connection) -> Result<i64> {
        Ok(conn.query_row("SELECT COALESCE(MAX(version),0) FROM schema_migrations", [], |r| r.get(0))?)
    }
    fn counts(conn: &Connection) -> Result<(i64, i64)> {
        Ok((conn.query_row("SELECT COUNT(*) FROM assets", [], |r| r.get(0))?, conn.query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))?))
    }

    /// Online backup to a file (SQLite backup API). The copy gets an embedded `backup_manifest`
    /// (time, engine, schema, referenced blob hashes) and must pass `PRAGMA integrity_check`.
    pub fn backup_to(&self, dest: &Path) -> Result<BackupInfo> {
        if dest.exists() { std::fs::remove_file(dest)?; }  // the save dialog already confirmed overwrite
        let mut out = Connection::open(dest)?;
        {
            let b = rusqlite::backup::Backup::new(&self.conn, &mut out)?;
            b.run_to_completion(256, std::time::Duration::from_millis(5), None)?;
        }
        let blobs: Vec<String> = {
            let mut st = out.prepare("SELECT DISTINCT waveform_blob FROM analysis_revisions WHERE waveform_blob IS NOT NULL")?;
            let v = st.query_map([], |r| r.get(0))?.flatten().collect(); v
        };
        let schema = Self::schema_version(&out)?;
        out.execute_batch("CREATE TABLE backup_manifest(key TEXT PRIMARY KEY, value TEXT NOT NULL);")?;
        let created = now_utc();
        for (k, v) in [("created_at", created.clone()), ("engine", crate::engine::engine_version()), ("schema_version", schema.to_string()),
                       ("blob_hashes", serde_json::to_string(&blobs).unwrap())] {
            out.execute("INSERT INTO backup_manifest(key, value) VALUES (?1, ?2)", params![k, v])?;
        }
        let integrity: String = out.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if integrity != "ok" { return Err(HostError::new("integrity", format!("backup failed verification: {integrity}"))); }
        let (assets, projects) = Self::counts(&out)?;
        drop(out);
        Ok(BackupInfo { path: dest.to_string_lossy().into(), bytes: std::fs::metadata(dest)?.len(), schema_version: schema, assets, projects, created_at: created })
    }

    /// Replaces the library database with a verified backup. The current library is first saved to
    /// `backups/pre-restore-<time>.sqlite` (never skipped), so a restore can itself be undone.
    pub fn restore_from(&mut self, src: &Path) -> Result<RestoreReport> {
        let own = self.root.join("library.sqlite");
        if src.canonicalize().ok() == own.canonicalize().ok() { return Err(HostError::invalid("that is the live library file")); }
        let src_conn = Connection::open_with_flags(src, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
            .map_err(|_| HostError::invalid("not a SUBMOTIF backup"))?;
        let integrity: String = src_conn.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| HostError::invalid("not a SUBMOTIF backup (unreadable database)"))?;
        if integrity != "ok" { return Err(HostError::new("integrity", format!("backup is damaged: {integrity}"))); }
        let has = |t: &str| src_conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1", [t], |r| r.get::<_, i64>(0)).unwrap_or(0) == 1;
        if !(has("schema_migrations") && has("assets") && has("projects") && has("project_revisions")) { return Err(HostError::invalid("not a SUBMOTIF backup")); }
        let schema_before = Self::schema_version(&src_conn)?;
        let current = MIGRATIONS.iter().map(|m| m.0).max().unwrap_or(0);
        if schema_before > current { return Err(HostError::new("unsupported", "backup was written by a newer version of SUBMOTIF")); }
        // safety copy of the current library first
        std::fs::create_dir_all(self.root.join("backups"))?;
        let safety = self.root.join("backups").join(format!("pre-restore-{}-{}.sqlite", now_utc().replace([':', '-'], "").replace('.', ""), &crate::util::new_id()[..8]));
        self.backup_to(&safety)?;
        {
            let b = rusqlite::backup::Backup::new(&src_conn, &mut self.conn)?;
            b.run_to_completion(256, std::time::Duration::from_millis(5), None)?;
        }
        self.conn.execute_batch("DROP TABLE IF EXISTS backup_manifest;")?;
        self.migrate()?;
        let schema_after = Self::schema_version(&self.conn)?;
        let integrity: String = self.conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if integrity != "ok" { return Err(HostError::new("integrity", format!("restored library failed verification: {integrity}; the previous library is at {}", safety.display()))); }
        let blobs: Vec<String> = {
            let mut st = self.conn.prepare("SELECT DISTINCT waveform_blob FROM analysis_revisions WHERE waveform_blob IS NOT NULL")?;
            let v = st.query_map([], |r| r.get(0))?.flatten().collect(); v
        };
        let missing_waveforms = blobs.iter().filter(|h: &&String| h.len() < 3 || !self.root.join("blobs").join(&h[..2]).join(h.as_str()).exists()).count();
        let (assets, projects) = Self::counts(&self.conn)?;
        Ok(RestoreReport { from: src.to_string_lossy().into(), safety_backup: safety.to_string_lossy().into(), schema_before, schema_after, assets, projects, missing_waveforms })
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupInfo { pub path: String, pub bytes: u64, pub schema_version: i64, pub assets: i64, pub projects: i64, pub created_at: String }

#[derive(Debug, Clone, Serialize)]
pub struct RestoreReport {
    pub from: String,
    /// Automatic copy of the library as it was before the restore.
    pub safety_backup: String,
    pub schema_before: i64,
    pub schema_after: i64,
    pub assets: i64,
    pub projects: i64,
    /// Waveform overview blobs referenced by the backup but absent on this machine (re-analyse to regenerate).
    pub missing_waveforms: usize,
}

#[cfg(test)]
mod registry_tests {
    use super::MIGRATIONS;

    /// Every migration is in DECISIONS/MIGRATION_REGISTRY.md under its number with the same SQL fingerprint, and the
    /// registry's next free number is above all of them (migration numbers are global across branches).
    #[test]
    fn migrations_match_registry() {
        let reg = include_str!("../../DECISIONS/MIGRATION_REGISTRY.md");
        let canon = &reg[reg.find("## Canonical sequence").expect("canonical section")..reg.find("## Older numberings").expect("older section")];
        for (v, sql) in MIGRATIONS {
            let fp = &crate::util::sha256_bytes(sql.as_bytes())[..12];
            let row = canon.lines().find(|l| l.starts_with(&format!("| {v} |"))).unwrap_or_else(|| panic!("migration {v} is not in the registry"));
            assert!(row.contains(&format!("`{fp}`")), "migration {v}: registry fingerprint differs from the SQL ({fp}); never edit an applied migration");
        }
        let next: i64 = reg.split("Next free number: **").nth(1).and_then(|r| r.split("**").next()).and_then(|n| n.parse().ok()).expect("next free number");
        assert!(MIGRATIONS.iter().all(|m| m.0 < next), "next free number must be above every migration");
    }
    /// The library made by the 19 Dec 2026 test .dmg (Talk line, schema 8: 6 transfer_trials, 7 music_jobs,
    /// 8 music_jobs columns) upgrades to the canonical sequence without losing a table or a column.
    #[test]
    fn talk_line_test_dmg_library_upgrades() {
        const OLD_6: &str = r#"
CREATE TABLE transfer_trials(
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  advance_beats INTEGER NOT NULL CHECK(advance_beats IN (4,8)),
  kind TEXT NOT NULL CHECK(kind IN ('exposure','repeat')),
  answer TEXT,
  correct INTEGER CHECK(correct IN (0,1)),
  created_at TEXT NOT NULL
);
"#;
        const OLD_7: &str = r#"
CREATE TABLE music_jobs(
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  brief_json TEXT NOT NULL,
  prompt TEXT NOT NULL,
  digest TEXT NOT NULL,
  price_usd REAL NOT NULL CHECK(price_usd >= 0),
  status TEXT NOT NULL CHECK(status IN ('queued','running','succeeded','failed','blocked','unknown_submission','discarded')),
  billed TEXT NOT NULL CHECK(billed IN ('no','yes','unknown')),
  error TEXT,
  provider_id TEXT,
  plan_text TEXT,
  wav_sha256 TEXT,
  wav_info_json TEXT,
  asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  project_id TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX music_jobs_created ON music_jobs(created_at);
"#;
        const OLD_8: &str = r#"
ALTER TABLE music_jobs ADD COLUMN editable INTEGER NOT NULL DEFAULT 0 CHECK(editable IN (0,1));
ALTER TABLE music_jobs ADD COLUMN parent_id TEXT REFERENCES music_jobs(id);
ALTER TABLE music_jobs ADD COLUMN instruction TEXT;
"#;
        let dir = std::env::temp_dir().join(format!("sm-mig-{}", crate::util::new_id()));
        std::fs::create_dir_all(dir.join("blobs")).unwrap();
        {
            let c = rusqlite::Connection::open(dir.join("library.sqlite")).unwrap();
            c.execute_batch("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL, migration_hash TEXT NOT NULL);").unwrap();
            let steps: Vec<(i64, &str)> = MIGRATIONS[..5].iter().map(|m| (m.0, m.1)).chain([(6, OLD_6), (7, OLD_7), (8, OLD_8)]).collect();
            for (v, sql) in steps {
                c.execute_batch(sql).unwrap();
                c.execute("INSERT INTO schema_migrations VALUES (?1, 'x', ?2)", rusqlite::params![v, crate::util::sha256_bytes(sql.as_bytes())]).unwrap();
            }
            c.execute("INSERT INTO music_jobs(id, request_id, model, brief_json, prompt, digest, price_usd, status, billed, created_at, editable) VALUES ('j','req-old-0001','lyria-4','{}','p','d',0.1,'succeeded','yes','2026-12-19T12:00:00Z',1)", []).unwrap();
        }
        let db = super::Db::open(&dir).unwrap();
        for t in ["asset_licences", "transfer_trials", "drum_marks", "music_jobs", "groove_takes"] {
            assert!(db.conn.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get::<_, i64>(0)).is_ok(), "{t} missing after upgrade");
        }
        let kept: (String, i64) = db.conn.query_row("SELECT request_id, editable FROM music_jobs WHERE id='j'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!(kept, ("req-old-0001".into(), 1), "existing takes survive");
        let top: i64 = db.conn.query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0)).unwrap();
        assert_eq!(top, MIGRATIONS.iter().map(|m| m.0).max().unwrap());
        drop(db);
        let _ = std::fs::remove_dir_all(dir);
    }
}

