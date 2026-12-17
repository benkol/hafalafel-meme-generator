CREATE TABLE `search_daily` (
	`day` text NOT NULL,
	`q` text NOT NULL,
	`searches` integer DEFAULT 0 NOT NULL,
	`misses` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `q`)
);
--> statement-breakpoint
CREATE TABLE `site_daily` (
	`day` text PRIMARY KEY NOT NULL,
	`visits` integer DEFAULT 0 NOT NULL
);
