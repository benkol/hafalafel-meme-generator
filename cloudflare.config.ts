import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "falafel-memes",
		compatibilityDate: "2026-12-01",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "worker/index.ts",
		domains: ["g.hafalafel.com"],
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/api/*",
				"/media/*",
				"/t/*",
				"/m/*",
				"/generator.php",
				"/sitemap.xml",
				"/robots.txt",
			],
		},
		env: {
			MEDIA_BASE_URL: bindings.text("https://media.hafalafel.com"),
			// Signs the short-lived Impacta font tokens. Locally: put FONT_SECRET=... in .dev.vars.
			FONT_SECRET: bindings.secret(),
			ASSETS: bindings.assets(),
			// Admin sign-in (Cloudflare Access). From the "Falafel memes admin" Access application; see README.
			ACCESS_TEAM_DOMAIN: bindings.text("winter-hall-e174.cloudflareaccess.com"),
			ACCESS_AUD: bindings.text("e2482a3ce79513c7e52665da1f05353c15e7bc0de26a401bbb3a0fef549c943d"),
			// Turnstile on the suggestion forms. The site key is public.
			TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAGzG_vO1ypLaqiFl"),
			TURNSTILE_SECRET: bindings.secret(),
			DB: bindings.d1({
				name: "falafel-memes",
				id: "576011fe-2bc3-4971-8f7a-3b31eb3351a8",
			}),
			MEDIA: bindings.r2({
				name: "falafel-memes-media",
			}),
			PRIVATE: bindings.r2({
				name: "falafel-memes-private",
			}),
		},
	},
});
