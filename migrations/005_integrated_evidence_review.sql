ALTER TABLE evidence_blocks ADD COLUMN semantic_reliability TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE evidence_blocks ADD COLUMN reliability_reason TEXT NOT NULL DEFAULT 'Semantic reliability has not been assessed.';
ALTER TABLE evidence_blocks ADD COLUMN assessment_provider TEXT NOT NULL DEFAULT 'unassessed';
ALTER TABLE evidence_blocks ADD COLUMN assessment_model TEXT NOT NULL DEFAULT 'unassessed';
ALTER TABLE evidence_blocks ADD COLUMN assessment_prompt_version TEXT NOT NULL DEFAULT 'unassessed';
ALTER TABLE evidence_blocks ADD COLUMN assessed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE evidence_blocks ADD COLUMN reviewed_text TEXT;
ALTER TABLE evidence_blocks ADD COLUMN reviewed_by TEXT;
ALTER TABLE evidence_blocks ADD COLUMN reviewed_at TEXT;

CREATE TABLE evidence_block_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  evidence_block_id TEXT NOT NULL REFERENCES evidence_blocks(id) ON DELETE CASCADE,
  reviewed_text TEXT NOT NULL,
  reviewed_by TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  UNIQUE(evidence_block_id, reviewed_at)
);
