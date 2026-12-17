ALTER TABLE presence ADD COLUMN emote TEXT;
--> statement-breakpoint
ALTER TABLE presence ADD COLUMN jump REAL NOT NULL DEFAULT 0;
