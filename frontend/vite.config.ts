import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build:
    mode === "check"
      ? {
          outDir: "node_modules/.cache/vite-check",
          copyPublicDir: false,
        }
      : undefined,
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: [".trycloudflare.com"],
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
}));
