CREATE TABLE IF NOT EXISTS source_images (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  image_order INTEGER NOT NULL CHECK (image_order >= 0),
  image_hash TEXT NOT NULL CHECK (length(image_hash) = 64),
  content_type TEXT NOT NULL CHECK (
    content_type IN ('image/jpeg','image/png','image/webp','image/avif')
  ),
  byte_length INTEGER NOT NULL CHECK (byte_length > 0),
  storage_path TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  UNIQUE (source_id, image_order),
  UNIQUE (source_id, image_hash)
);

CREATE TABLE IF NOT EXISTS ocr_runs (
  id TEXT PRIMARY KEY,
  image_id TEXT NOT NULL REFERENCES source_images(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  model_version TEXT NOT NULL,
  api_region TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'success','low_quality','rate_limited','provider_unavailable',
      'model_unavailable','malformed_response'
    )
  ),
  request_id TEXT,
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  estimated_cost_cny REAL,
  error_code TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ocr_regions (
  id TEXT PRIMARY KEY,
  ocr_run_id TEXT NOT NULL REFERENCES ocr_runs(id) ON DELETE CASCADE,
  image_id TEXT NOT NULL REFERENCES source_images(id) ON DELETE CASCADE,
  image_order INTEGER NOT NULL CHECK (image_order >= 0),
  image_hash TEXT NOT NULL CHECK (length(image_hash) = 64),
  region_order INTEGER NOT NULL CHECK (region_order >= 0),
  ocr_text TEXT NOT NULL CHECK (length(trim(ocr_text)) > 0),
  bounding_box_json TEXT NOT NULL,
  confidence REAL,
  confidence_source TEXT NOT NULL CHECK (
    confidence_source IN ('provider','derived','unavailable')
  ),
  human_verified INTEGER NOT NULL DEFAULT 0 CHECK (human_verified IN (0,1)),
  corrected_text TEXT,
  ocr_provider TEXT NOT NULL,
  ocr_model TEXT NOT NULL,
  ocr_model_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (
    (confidence IS NULL AND confidence_source = 'unavailable')
    OR
    (confidence IS NOT NULL AND confidence_source IN ('provider','derived'))
  ),
  UNIQUE (ocr_run_id, region_order)
);

CREATE TABLE IF NOT EXISTS point_image_evidence (
  point_id TEXT NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES ocr_regions(id),
  PRIMARY KEY (point_id, region_id)
);

CREATE INDEX IF NOT EXISTS idx_source_images_source_order
  ON source_images(source_id, image_order);
CREATE INDEX IF NOT EXISTS idx_ocr_runs_image
  ON ocr_runs(image_id, completed_at);
CREATE INDEX IF NOT EXISTS idx_ocr_regions_image_order
  ON ocr_regions(image_id, region_order);
