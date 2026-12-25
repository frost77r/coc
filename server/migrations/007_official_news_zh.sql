-- Add nullable Chinese translations; rerunning this migration is safe.
ALTER TABLE official_news ADD COLUMN title_zh TEXT;
ALTER TABLE official_news ADD COLUMN summary_zh TEXT;
