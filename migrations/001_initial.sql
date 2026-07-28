PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','awaiting_review','failed','completed')),
  card_id TEXT,
  failure_code TEXT,
  failure_message TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL,
  author TEXT,
  raw_text TEXT NOT NULL,
  blocks_json TEXT NOT NULL,
  content_fingerprint TEXT NOT NULL,
  extracted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_cards (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  status TEXT NOT NULL CHECK (status IN ('draft','confirmed','failed','deleted')),
  index_status TEXT NOT NULL CHECK (index_status IN ('not_indexed','pending','indexed','failed')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  deleted_at TEXT,
  current_revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS card_versions (
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  revision INTEGER NOT NULL,
  title TEXT NOT NULL,
  one_sentence_summary TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  generation_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('ai','user')),
  PRIMARY KEY (card_id, revision)
);

CREATE TABLE IF NOT EXISTS evidence_spans (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  locator TEXT NOT NULL,
  quote TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_points (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  revision INTEGER NOT NULL,
  statement TEXT NOT NULL,
  grounding_status TEXT NOT NULL CHECK (grounding_status IN ('valid','invalid'))
);

CREATE TABLE IF NOT EXISTS point_evidence (
  point_id TEXT NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  evidence_id TEXT NOT NULL REFERENCES evidence_spans(id),
  PRIMARY KEY (point_id, evidence_id)
);

CREATE TABLE IF NOT EXISTS ai_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  revision INTEGER NOT NULL,
  suggestion TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  revision INTEGER NOT NULL,
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS embeddings (
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  model TEXT NOT NULL,
  vector_json TEXT NOT NULL,
  indexed_at TEXT NOT NULL,
  PRIMARY KEY (card_id, model)
);

CREATE TABLE IF NOT EXISTS indexing_outbox (
  card_id TEXT PRIMARY KEY REFERENCES knowledge_cards(id),
  status TEXT NOT NULL CHECK (status IN ('pending','indexed','failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS card_search USING fts5(
  card_id UNINDEXED,
  title,
  summary,
  knowledge_points,
  tags
);

CREATE TABLE IF NOT EXISTS telemetry_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  value REAL NOT NULL,
  metadata_json TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
