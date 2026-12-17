CREATE TABLE blackjack_tables (room TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 0, mutation TEXT, state TEXT NOT NULL);
