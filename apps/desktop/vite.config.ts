import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react()],
  // Replica equipment skins of third-party products are compiled in ONLY with SUBMOTIF_LICENSED_SKINS=1
  // (requires written licences, see COMMERCIAL/LICENSED_SKINS.md). Otherwise the constant is `false` and
  // the bundler removes the skins and their dynamic import entirely (checked by tools/sbom.py).
  define: { __LICENSED_SKINS__: JSON.stringify(process.env.SUBMOTIF_LICENSED_SKINS === "1") },
  // Default build: the only replicas present are Pioneer DJ units (owner decision, ADR-069 addenda 2–4). Everything
  // under components/licensed/ goes into ONE chunk, "pioneer-*", the only file tools/sbom.py lets carry their names.
  build: process.env.SUBMOTIF_LICENSED_SKINS === "1" ? {} : {
    chunkSizeWarningLimit: 1500,
    rollupOptions: { output: { manualChunks: (id: string) => (id.includes("/components/licensed/") ? "pioneer" : undefined) } },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
