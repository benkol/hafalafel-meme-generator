import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "falafel-memes",
		compatibilityDate: "2026-12-01",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "worker/index.ts",
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/api/*",
				"/media/*",
				"/t/*",
				"/generator.php",
			],
		},
		env: {
			MEDIA_BASE_URL: bindings.text("https://media.hafalafel.com"),
			// Signs the short-lived Impacta font tokens. Locally: put FONT_SECRET=... in .dev.vars.
			FONT_SECRET: bindings.secret(),
			ASSETS: bindings.assets(),
			// Admin sign-in (Cloudflare Access). Fill these in after creating the Access application; see README.
			ACCESS_TEAM_DOMAIN: bindings.text(""),
			ACCESS_AUD: bindings.text(""),
			// Turnstile on the suggestion forms. This is Cloudflare's public test key until the real one is created.
			TURNSTILE_SITE_KEY: bindings.text("1x00000000000000000000AA"),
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
