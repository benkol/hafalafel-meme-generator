// Builds the design preview as ONE self-contained HTML file (dist-preview/index.html),
// for sharing and review without running the app.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  build: { outDir: "dist-preview", assetsInlineLimit: 100_000_000 },
});
