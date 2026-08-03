CREATE TABLE text_card_runs (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','completed','unsupported','failed')),
  stage TEXT NOT NULL CHECK (stage IN ('queued','extracting','classifying','generating','completed','unsupported','failed')),
  title TEXT,
  body_text TEXT,
  canonical_url TEXT,
  extraction_diagnostics_json TEXT,
  extracted_at TEXT,
  classification_json TEXT,
  classification_source TEXT CHECK (classification_source IN ('llm','extraction_gate')),
  classification_provider TEXT,
  classification_model TEXT,
  classification_prompt_version TEXT,
  classified_at TEXT,
  template_type TEXT CHECK (template_type IN ('interview','knowledge','experience')),
  template_version TEXT,
  result_json TEXT,
  failure_code TEXT,
  failure_reason TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX text_card_runs_status_idx ON text_card_runs(status, started_at DESC);
