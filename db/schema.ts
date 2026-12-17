// D1 (SQLite) schema for the meme generator. See the plan doc, "Data model".
// Change this file, then run `npm run db:generate` to write a new migration.
import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch())`;
const createdAt = () => integer("created_at", { mode: "timestamp" }).notNull().default(now);
const updatedAt = () => integer("updated_at", { mode: "timestamp" }).notNull().default(now);

export const STATUS = ["pending", "published", "hidden", "rejected"] as const;

export const templates = sqliteTable(
  "templates",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull(),
    titleHe: text("title_he"),
    titleEn: text("title_en"),
    descriptionHe: text("description_he"),
    infoUrl: text("info_url"),
    origin: text("origin", { enum: ["il", "intl"] }).notNull().default("intl"),
    status: text("status", { enum: STATUS }).notNull().default("pending"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    imageKey: text("image_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    phash: text("phash"),
    legacyId: integer("legacy_id"),
    legacyFile: text("legacy_file"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    publishedAt: integer("published_at", { mode: "timestamp" }),
  },
  (t) => [
    uniqueIndex("templates_slug_uq").on(t.slug),
    uniqueIndex("templates_legacy_id_uq").on(t.legacyId),
    index("templates_status_idx").on(t.status, t.publishedAt),
  ],
);

export const templateAliases = sqliteTable(
  "template_aliases",
  {
    templateId: integer("template_id").notNull().references(() => templates.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (t) => [primaryKey({ columns: [t.templateId, t.alias] })],
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  nameHe: text("name_he").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const templateTags = sqliteTable(
  "template_tags",
  {
    templateId: integer("template_id").notNull().references(() => templates.id, { onDelete: "cascade" }),
    tagId: integer("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.templateId, t.tagId] }), index("template_tags_tag_idx").on(t.tagId)],
);

export const templateStats = sqliteTable("template_stats", {
  templateId: integer("template_id").primaryKey().references(() => templates.id, { onDelete: "cascade" }),
  opensTotal: integer("opens_total").notNull().default(0),
  downloadsTotal: integer("downloads_total").notNull().default(0),
  sharesTotal: integer("shares_total").notNull().default(0),
  lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
});

export const usageDaily = sqliteTable(
  "usage_daily",
  {
    day: text("day").notNull(), // YYYY-MM-DD (UTC)
    templateId: integer("template_id").notNull().references(() => templates.id, { onDelete: "cascade" }),
    opens: integer("opens").notNull().default(0),
    downloads: integer("downloads").notNull().default(0),
    shares: integer("shares").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.templateId] }), index("usage_daily_template_idx").on(t.templateId, t.day)],
);

// Light analytics. No cookies, IPs or user ids: only daily counts. Each browser sends each event at most once a day.
export const siteDaily = sqliteTable("site_daily", {
  day: text("day").primaryKey(), // YYYY-MM-DD (UTC)
  visits: integer("visits").notNull().default(0),
});

/** What people search for on the home page, normalized. `misses` counts searches with no results. Kept 180 days. */
export const searchDaily = sqliteTable(
  "search_daily",
  {
    day: text("day").notNull(),
    q: text("q").notNull(),
    searches: integer("searches").notNull().default(0),
    misses: integer("misses").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.q] })],
);

export const stickers = sqliteTable(
  "stickers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    nameHe: text("name_he"),
    category: text("category"),
    status: text("status", { enum: STATUS }).notNull().default("pending"),
    imageKey: text("image_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    usesTotal: integer("uses_total").notNull().default(0),
    legacyId: integer("legacy_id"),
    legacyFile: text("legacy_file"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("stickers_legacy_id_uq").on(t.legacyId), index("stickers_status_idx").on(t.status, t.sortOrder)],
);

export const submissions = sqliteTable("submissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["template", "sticker"] }).notNull(),
  entityId: integer("entity_id").notNull(),
  submitterName: text("submitter_name"),
  submitterEmail: text("submitter_email"),
  ipHash: text("ip_hash"),
  note: text("note"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  decisionReason: text("decision_reason"),
  createdAt: createdAt(),
});

export const sharedMemes = sqliteTable(
  "shared_memes",
  {
    code: text("code").primaryKey(), // 7 chars
    imageKey: text("image_key").notNull(),
    templateId: integer("template_id").references(() => templates.id, { onDelete: "set null" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    views: integer("views").notNull().default(0),
    ipHash: text("ip_hash"),
    status: text("status", { enum: ["live", "hidden"] }).notNull().default("live"),
    createdAt: createdAt(),
    lastViewedAt: integer("last_viewed_at", { mode: "timestamp" }),
  },
  (t) => [index("shared_memes_created_idx").on(t.createdAt)],
);

export const fonts = sqliteTable("fonts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source", { enum: ["google", "licensed"] }).notNull(),
  family: text("family").notNull().unique(),
  labelHe: text("label_he"),
  weights: text("weights", { mode: "json" }).$type<number[]>().notNull(),
  supportsHebrew: integer("supports_hebrew", { mode: "boolean" }).notNull().default(false),
  fileKey: text("file_key"), // licensed fonts only, in the PRIVATE bucket
  creditName: text("credit_name"),
  creditUrl: text("credit_url"),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  isPinned: integer("is_pinned", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const reports = sqliteTable("reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["template", "sticker", "shared_meme"] }).notNull(),
  entityId: text("entity_id").notNull(),
  reason: text("reason"),
  ipHash: text("ip_hash"),
  status: text("status", { enum: ["open", "dismissed", "actioned"] }).notNull().default("open"),
  createdAt: createdAt(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  adminEmail: text("admin_email").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  diff: text("diff", { mode: "json" }),
  createdAt: createdAt(),
});
