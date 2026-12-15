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
			],
		},
		env: {
			MEDIA_BASE_URL: bindings.text("https://media.hafalafel.com"),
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
