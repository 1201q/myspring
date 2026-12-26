import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

/**
 * When `VITE_DATA_BASE_URL` points static `/data/*` assets at an external CDN/R2,
 * copy only the lightweight app-level files from `public/` (styles, favicon, robots, llms.txt)
 * so local builds match Vercel builds without copying 300+ MB of `public/data/`.
 */
function copyPublicWithoutData(publicDir: string, outDir: string): Plugin {
  return {
    name: "copy-public-without-data",
    apply: "build",
    closeBundle() {
      if (!fs.existsSync(publicDir)) return;
      fs.mkdirSync(outDir, { recursive: true });
      for (const entry of fs.readdirSync(publicDir, { withFileTypes: true })) {
        if (entry.name === "data") continue;
        const src = path.join(publicDir, entry.name);
        const dest = path.join(outDir, entry.name);
        fs.cpSync(src, dest, { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootDir = import.meta.dirname;
  const env = loadEnv(mode, rootDir, "VITE_");
  const externalDataBase = (process.env.VITE_DATA_BASE_URL ?? env.VITE_DATA_BASE_URL ?? "").trim();
  const skipPublicData = mode !== "check" && externalDataBase.length > 0;
  const publicDir = path.resolve(rootDir, "public");
  const outDir = path.resolve(rootDir, "dist");

  return {
    plugins: [
      react(),
      ...(skipPublicData ? [copyPublicWithoutData(publicDir, outDir)] : []),
    ],
    build:
      mode === "check"
        ? {
            outDir: "node_modules/.cache/vite-check",
            copyPublicDir: false,
          }
        : skipPublicData
          ? {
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
  };
});
