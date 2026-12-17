// Builds the design preview as ONE self-contained HTML file (dist-preview/index.html),
// for sharing and review without running the app.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile(),
    {
      name: "preview-meta",
      transformIndexHtml: (html) =>
        html
          .replace(/<title>.*<\/title>/, "<title>מערכת העיצוב · מחולל הממים</title>")
          .replace(
            "</title>",
            '</title>\n    <meta name="claude:search" content="Design system preview for a Hebrew right-to-left meme generator web app. Shows colour tokens in light and dark mode, Heebo type scale, buttons, chips, sliders, colour picker, sheets and toasts, plus phone mock-ups of the template gallery and the meme editor. Colours taken from the falafel-bowl logo: falafel-orange accent, sky-blue canvas backdrop, bowl-yellow highlight, warm neutrals." />',
          ),
    },
  ],
  define: { "import.meta.env.VITE_DESIGN_PREVIEW": JSON.stringify("1") },
  build: { outDir: "dist-preview", assetsInlineLimit: 100_000_000 },
});
