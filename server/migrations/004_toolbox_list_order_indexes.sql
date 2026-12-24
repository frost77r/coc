-- Align saved toolbox list indexes with the ORDER BY used by list endpoints.
CREATE INDEX IF NOT EXISTS idx_saved_armies_owner_created
  ON coc_saved_armies(_openid, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_saved_layouts_owner_created
  ON coc_saved_layouts(_openid, created_at DESC);
