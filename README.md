# מחולל הממים של הפלאפל

Rebuild of g.hafalafel.com on Cloudflare's free plan: React + Vite + TypeScript front end, a Hono Worker for the API, D1 for the catalog and R2 for images.

```
src/                 front end (React, Tailwind v4, RTL)
  styles/tokens.css  design tokens, light + dark
  ui/                shared components (Button, Chip, Segmented, SliderField, ColorField, Switch, TextField, Sheet, Toast, TemplateCard)
  pages/DesignPreview.tsx   design system preview (what the app shows in phase 1)
worker/index.ts      API (Hono) at /api/*
db/schema.ts         D1 schema (Drizzle); migrations/ is generated from it
cloudflare.config.ts Worker, D1 and R2 bindings (Cloudflare's `cf` config)
scripts/migrate-legacy/   one-time import of the old site
```

## Run locally

```
npm install
npm run db:migrate:local
npm run dev
```

`npm run build:preview` writes the design preview as one HTML file to `dist-preview/index.html`.

## One-time Cloudflare setup

You need a free Cloudflare account with `hafalafel.com` added (nameservers can wait).

```
npx cf auth login
npx cf d1 create --name falafel-memes --primary-location-hint weur   # paste the id into cloudflare.config.ts (bindings.d1 → id)
npx cf r2 buckets create --name falafel-memes-media --location-hint weur
npx cf r2 buckets create --name falafel-memes-private --location-hint weur
npm run db:migrate
```

The exact `cf` command names can be checked with `npx cf cli search "<what you want to do>"`.

## Import the old site

1. Convert (runs locally, about 2 minutes, safe to re-run):
   ```
   npm run legacy:convert -- --dump "..\Old meme generator\shimshia_memegen.sql" --src "..\Old meme generator\files.zip"
   ```
   Use the zip, not the unpacked folder: Windows merges file names that differ only in case (`.jpg` / `.JPG`), so the folder loses a few templates.
   Output goes to `legacy-out/` (ignored by git). Read `legacy-out/report.md` for everything skipped or flagged.
2. Copy `.env.example` to `.env` and fill it in (R2 API token and a D1 Edit API token).
3. Upload images and load the rows:
   ```
   npm run legacy:upload
   npm run legacy:load-d1
   ```

## Rules

- Hebrew UI, `dir="rtl"`. Use logical utilities (`ms-`, `pe-`, `start-`, `end-`), never `ml-`/`pr-`/`left-`/`right-`.
- Components use token names (`bg-surface`, `text-fg-muted`, `bg-accent`), never raw colours.
- Blue (`accent`) only for the main action and the selected item. Red (`danger`) only for delete.
- Every icon-only button has a Hebrew `label` (aria-label + tooltip). Touch targets are at least 44px.
- Impacta lives only in the private bucket and is never referenced from CSS.
