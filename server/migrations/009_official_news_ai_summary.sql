-- Schema migration runner records this version transactionally, making this one-time ALTER idempotent.
ALTER TABLE official_news ADD COLUMN ai_summary_zh TEXT NOT NULL DEFAULT '';
