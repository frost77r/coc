-- Store the fetched article body and its generated Chinese detail interpretation.
ALTER TABLE official_news ADD COLUMN body_en TEXT NOT NULL DEFAULT '';
ALTER TABLE official_news ADD COLUMN ai_detail_zh TEXT NOT NULL DEFAULT '';
