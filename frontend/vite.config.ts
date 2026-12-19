import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // In development the API runs separately on port 8000.
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
  // The offline copy (scripts/start-offline.ps1) asks the same backend, from this PC, with no internet.
  preview: { port: 4173, proxy: { "/api": "http://127.0.0.1:8000" } },
  build: { chunkSizeWarningLimit: 900 },
});
