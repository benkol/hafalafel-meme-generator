CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`admin_email` text NOT NULL,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text,
	`diff` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fonts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`family` text NOT NULL,
	`label_he` text,
	`weights` text NOT NULL,
	`supports_hebrew` integer DEFAULT false NOT NULL,
	`file_key` text,
	`credit_name` text,
	`credit_url` text,
	`is_default` integer DEFAULT false NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fonts_family_unique` ON `fonts` (`family`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`reason` text,
	`ip_hash` text,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shared_memes` (
	`code` text PRIMARY KEY NOT NULL,
	`image_key` text NOT NULL,
	`template_id` integer,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`ip_hash` text,
	`status` text DEFAULT 'live' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`last_viewed_at` integer,
	FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `shared_memes_created_idx` ON `shared_memes` (`created_at`);--> statement-breakpoint
CREATE TABLE `stickers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name_he` text,
	`category` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`image_key` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`uses_total` integer DEFAULT 0 NOT NULL,
	`legacy_id` integer,
	`legacy_file` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stickers_legacy_id_uq` ON `stickers` (`legacy_id`);--> statement-breakpoint
CREATE INDEX `stickers_status_idx` ON `stickers` (`status`,`sort_order`);--> statement-breakpoint
CREATE TABLE `submissions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`entity_id` integer NOT NULL,
	`submitter_name` text,
	`submitter_email` text,
	`ip_hash` text,
	`note` text,
	`reviewed_by` text,
	`reviewed_at` integer,
	`decision_reason` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name_he` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_slug_unique` ON `tags` (`slug`);--> statement-breakpoint
CREATE TABLE `template_aliases` (
	`template_id` integer NOT NULL,
	`alias` text NOT NULL,
	PRIMARY KEY(`template_id`, `alias`),
	FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `template_stats` (
	`template_id` integer PRIMARY KEY NOT NULL,
	`opens_total` integer DEFAULT 0 NOT NULL,
	`downloads_total` integer DEFAULT 0 NOT NULL,
	`shares_total` integer DEFAULT 0 NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `template_tags` (
	`template_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	PRIMARY KEY(`template_id`, `tag_id`),
	FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `template_tags_tag_idx` ON `template_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `templates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`title_he` text,
	`title_en` text,
	`description_he` text,
	`info_url` text,
	`origin` text DEFAULT 'intl' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	`image_key` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`phash` text,
	`legacy_id` integer,
	`legacy_file` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	`published_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `templates_slug_uq` ON `templates` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `templates_legacy_id_uq` ON `templates` (`legacy_id`);--> statement-breakpoint
CREATE INDEX `templates_status_idx` ON `templates` (`status`,`published_at`);--> statement-breakpoint
CREATE TABLE `usage_daily` (
	`day` text NOT NULL,
	`template_id` integer NOT NULL,
	`opens` integer DEFAULT 0 NOT NULL,
	`downloads` integer DEFAULT 0 NOT NULL,
	`shares` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `template_id`),
	FOREIGN KEY (`template_id`) REFERENCES `templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `usage_daily_template_idx` ON `usage_daily` (`template_id`,`day`);