ALTER TABLE workflow_runs ADD COLUMN card_ids_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE evidence_blocks (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  image_id TEXT NOT NULL REFERENCES source_images(id) ON DELETE CASCADE,
  image_order INTEGER NOT NULL,
  image_hash TEXT NOT NULL,
  block_order INTEGER NOT NULL,
  text TEXT NOT NULL,
  bounding_box_json TEXT NOT NULL,
  UNIQUE(source_id, block_order)
);

CREATE TABLE evidence_block_regions (
  evidence_block_id TEXT NOT NULL REFERENCES evidence_blocks(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES ocr_regions(id),
  region_order INTEGER NOT NULL,
  PRIMARY KEY(evidence_block_id, region_id)
);

CREATE TABLE point_block_evidence (
  point_id TEXT NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  evidence_block_id TEXT NOT NULL REFERENCES evidence_blocks(id),
  PRIMARY KEY(point_id, evidence_block_id)
);
