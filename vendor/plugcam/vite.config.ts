import { defineConfig } from "vite";
import { svelte, vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import pkg from "./package.json" with { type: "json" };

// Tauri expects a fixed port and does not need the Vite overlay to clear the screen.
export default defineConfig({
  root: "app",
  plugins: [svelte({ preprocess: vitePreprocess() })],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { host: "0.0.0.0", port: 3000, strictPort: true, allowedHosts: true },
  build: { outDir: "../dist", emptyOutDir: true, target: "chrome120" },
});
