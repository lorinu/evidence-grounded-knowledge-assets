DROP TABLE IF EXISTS point_block_evidence;
DROP TABLE IF EXISTS evidence_block_regions;
DROP TABLE IF EXISTS evidence_blocks;
-- SQLite cannot safely drop card_ids_json on every supported runtime.
