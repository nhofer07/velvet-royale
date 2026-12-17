ALTER TABLE presence ADD COLUMN heading REAL NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE presence ADD COLUMN moving INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE room_seats (room TEXT NOT NULL, seat TEXT NOT NULL, profile TEXT NOT NULL UNIQUE, at INTEGER NOT NULL, PRIMARY KEY(room,seat));
--> statement-breakpoint
CREATE TABLE rtc_signals (id TEXT PRIMARY KEY, room TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX rtc_inbox ON rtc_signals(room,recipient,at);
