CREATE TABLE roulette_tables (
  room TEXT PRIMARY KEY,
  round INTEGER NOT NULL,
  closes INTEGER NOT NULL,
  spin_at INTEGER,
  last_round INTEGER,
  last_spin_at INTEGER
);
--> statement-breakpoint
CREATE INDEX roulette_pending_room ON profiles(json_extract(state,'$.pending.room'),json_extract(state,'$.pending.round'))
WHERE json_extract(state,'$.pending.room') IS NOT NULL;
