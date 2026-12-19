// Builds the website embed (embed/booth-scene.html) — the landing booth for submotif.onrender.com.
// Usage: npx vite build --config vite.embed.config.ts --outDir <site>/booth-scene --emptyOutDir
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "./",
  define: { __LICENSED_SKINS__: "false" },
  build: { chunkSizeWarningLimit: 2500, rollupOptions: { input: { index: "embed/booth-scene.html" } } },
});
