import Database from "better-sqlite3";
import path from "node:path";

let defaultDb: Database.Database | null = null;

export function createDatabase(dbPath?: string): Database.Database {
  const target = dbPath ?? process.env.VERISLIM_DB_PATH ?? path.resolve(process.cwd(), "verislim.db");
  const db = new Database(target);

  if (target !== ":memory:") {
    db.pragma("journal_mode = WAL");
  }
  db.pragma("synchronous = NORMAL");
  db.pragma("busy_timeout = 5000");

  initSchema(db);
  return db;
}

export function getDb(customDb?: Database.Database): Database.Database {
  if (customDb) {
    return customDb;
  }
  if (!defaultDb) {
    defaultDb = createDatabase();
  }
  return defaultDb;
}

export function closeDefaultDb(): void {
  if (defaultDb) {
    defaultDb.close();
    defaultDb = null;
  }
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS savings_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tool_name TEXT NOT NULL,
      raw_tokens INTEGER NOT NULL,
      slim_tokens INTEGER NOT NULL,
      saved_tokens INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sandbox_blobs (
      handle_id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      line_count INTEGER NOT NULL,
      raw_tokens INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS sandbox_lines_fts USING fts5(
      handle_id UNINDEXED,
      line_no UNINDEXED,
      content
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      tags TEXT NOT NULL,
      importance INTEGER NOT NULL,
      tokens INTEGER NOT NULL,
      expires_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id, importance DESC, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_dedup ON memories(user_id, content_hash);

    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
      id UNINDEXED,
      user_id UNINDEXED,
      content,
      tags
    );

    CREATE TABLE IF NOT EXISTS checkpoints (
      session_id TEXT PRIMARY KEY,
      goal TEXT NOT NULL,
      decisions TEXT NOT NULL,
      next_steps TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}
