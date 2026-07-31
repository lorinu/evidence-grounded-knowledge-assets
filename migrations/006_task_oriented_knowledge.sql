ALTER TABLE workflow_runs ADD COLUMN review_task_id TEXT;

ALTER TABLE knowledge_cards ADD COLUMN card_type TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE knowledge_cards ADD COLUMN parent_card_id TEXT REFERENCES knowledge_cards(id);
ALTER TABLE knowledge_cards ADD COLUMN sibling_order INTEGER;

ALTER TABLE card_versions ADD COLUMN structured_sections_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE card_versions ADD COLUMN question_text TEXT;
ALTER TABLE card_versions ADD COLUMN answer_text TEXT;
ALTER TABLE card_versions ADD COLUMN answer_status TEXT;
ALTER TABLE card_versions ADD COLUMN question_evidence_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE card_versions ADD COLUMN answer_evidence_ids_json TEXT NOT NULL DEFAULT '[]';

CREATE UNIQUE INDEX knowledge_cards_sibling_order
  ON knowledge_cards(parent_card_id, sibling_order)
  WHERE parent_card_id IS NOT NULL AND status <> 'deleted';

CREATE TRIGGER knowledge_cards_parent_scope_insert
BEFORE INSERT ON knowledge_cards
WHEN NEW.parent_card_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM knowledge_cards parent
    WHERE parent.id = NEW.parent_card_id AND parent.source_id = NEW.source_id
  ) THEN RAISE(ABORT, 'knowledge card parent must belong to the same source') END;
END;

CREATE TRIGGER knowledge_cards_parent_scope_update
BEFORE UPDATE OF parent_card_id, source_id ON knowledge_cards
WHEN NEW.parent_card_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM knowledge_cards parent
    WHERE parent.id = NEW.parent_card_id AND parent.source_id = NEW.source_id
  ) THEN RAISE(ABORT, 'knowledge card parent must belong to the same source') END;
END;

CREATE TABLE review_tasks (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_documents(id),
  generation_set_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','in_progress','completed')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE review_task_cards (
  review_task_id TEXT NOT NULL REFERENCES review_tasks(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL UNIQUE REFERENCES knowledge_cards(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('pending','confirmed','edited_and_confirmed','rejected')),
  card_revision INTEGER NOT NULL,
  PRIMARY KEY (review_task_id, card_id)
);

CREATE TABLE card_review_events (
  id TEXT PRIMARY KEY,
  review_task_id TEXT NOT NULL REFERENCES review_tasks(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES knowledge_cards(id),
  reviewer TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('confirmed','edited_and_confirmed','rejected')),
  method TEXT NOT NULL CHECK (method IN ('individual','batch')),
  batch_action_id TEXT,
  prior_revision INTEGER NOT NULL,
  new_revision INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX card_review_events_card_time ON card_review_events(card_id, created_at);
