# מחולל הממים של הפלאפל

Rebuild of g.hafalafel.com on Cloudflare's free plan: React + Vite + TypeScript front end, a Hono Worker for the API, D1 for the catalog and R2 for images.

```
src/                 front end (React, Tailwind v4, RTL)
  styles/tokens.css  design tokens, light + dark
  ui/                shared components (Button, Chip, Segmented, SliderField, ColorField, Switch, TextField, Sheet, Toast, TemplateCard)
  pages/             gallery (/), template page (/t/<slug>), suggest a template (/submit), design system preview (/design)
  admin/             admin panel (/admin): moderation queue, templates, stickers, fonts
  editor/            meme editor (/edit/<slug>, /edit for your own image), loaded only when opened
  data/google-fonts.json   every Google Font with weights and Hebrew support (npm run fonts:google)
worker/index.ts      API (Hono) at /api/*, images at /media/*, template page previews at /t/*
worker/font.ts       protected Impacta delivery
worker/submit.ts     public suggestions (templates, stickers) into the moderation queue
worker/admin.ts      admin API at /api/admin/*, checked by worker/access.ts (Cloudflare Access)
db/schema.ts         D1 schema (Drizzle); migrations/ is generated from it
cloudflare.config.ts Worker, D1 and R2 bindings (Cloudflare's `cf` config)
scripts/migrate-legacy/   one-time import of the old site
```

## Run locally

Create `.dev.vars` (ignored by git) with these two lines:

```
FONT_SECRET=any-long-random-string
TURNSTILE_SECRET=dev-skip
```

`dev-skip` turns the anti-spam check off, on localhost only. The admin panel at http://localhost:5173/admin opens without signing in locally; on the real site it sits behind Cloudflare Access.

```
npm install
npm run dev
```

The first time, fill the local database and buckets in a second terminal while `npm run dev` is running:

```
npm run db:seed:local                          # schema + the converted catalog from legacy-out/
npm run db:seed:local -- --limit 200           # only the 200 most used templates (quicker)
npm run db:seed:local -- --demo                # 8 sample templates, no legacy-out needed
npm run db:seed:local -- --font <impacta file> # also put Impacta into the LOCAL private bucket
```

It uses the dev server's Local Explorer API, so it never touches the real Cloudflare account. On localhost, images are served from the local bucket at `/media`.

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

## Before the first deploy

- Font token secret: `npx cf workers secrets update FONT_SECRET --worker falafel-memes --text <long random value>` (run after the first deploy). Without it the editor falls back to Heebo instead of Impacta. The same secret also salts the IP hashes used for rate limits.
- Turnstile (anti-spam on the suggestion forms): in the Cloudflare dashboard, Turnstile → Add widget, hostname `g.hafalafel.com`. Put the site key in `cloudflare.config.ts` (`TURNSTILE_SITE_KEY`, it is public) and the secret key with `npx cf workers secrets update TURNSTILE_SECRET --worker falafel-memes --text <secret key>`. Until then suggestions are refused.
- Admin sign-in (Cloudflare Access, free up to 50 users): Zero Trust → Access → Applications → Add a self-hosted application for `g.hafalafel.com` with two paths, `/admin` and `/api/admin`. Add a policy "Allow" with your email address (that list is the list of admins). Then copy the application's **AUD tag** into `ACCESS_AUD` and your team domain (`<team>.cloudflareaccess.com`) into `ACCESS_TEAM_DOMAIN` in `cloudflare.config.ts`, and deploy. The Worker checks Access's signed token on every admin request, so the admin API can't be reached around Access.
- Images: attach `media.hafalafel.com` to the `falafel-memes-media` bucket, and add a CORS rule on that bucket allowing `GET` from `https://g.hafalafel.com`. The editor loads templates with CORS so the finished meme can be exported; without the rule, download and share fail. Until the domain is attached you can set `MEDIA_BASE_URL` to `/media` in `cloudflare.config.ts` so the Worker serves images (this counts against the 100,000 requests a day).

## Automatic deploys

Every push to `main`, including merging a pull request, deploys the Worker with GitHub Actions (`.github/workflows/deploy.yml`). The workflow type-checks first, so a broken build is never uploaded. You can also start a deploy by hand: Actions → Deploy → Run workflow.

One-time setup:
1. Cloudflare dashboard → My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers**. Add **Account · D1 · Edit**. Set Account Resources to your account and Zone Resources to `hafalafel.com`. Create the token and copy it.
2. GitHub → this repo → Settings → Secrets and variables → Actions → New repository secret. Name it `CLOUDFLARE_API_TOKEN` and paste the token.

Database migrations are not run automatically. Run `npm run db:migrate` yourself before merging a change that needs one.

## Analytics

Admin → נתונים shows daily visits, template opens/downloads/shares, the most used templates, and what people search for (including searches with no results). It stores daily counters only: no cookies, no IPs, no user ids. Each browser counts each event at most once a day (kept in its own localStorage). Searches are kept 180 days. Needs migration `0001_analytics` (`npm run db:migrate`); until it runs, visit and search counts are skipped and the page shows template use only.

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
