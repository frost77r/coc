-- Schema migration runner records this version transactionally, making this one-time ALTER idempotent.
ALTER TABLE official_news ADD COLUMN ai_image_url TEXT NOT NULL DEFAULT '';
