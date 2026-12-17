CREATE TABLE profiles (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT, salt TEXT, state TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, room TEXT);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, profile TEXT NOT NULL, expiry INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE rooms (code TEXT PRIMARY KEY, secret TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE presence (profile TEXT PRIMARY KEY, room TEXT NOT NULL, name TEXT NOT NULL, x REAL NOT NULL, z REAL NOT NULL, at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX room_presence ON presence(room,at);
