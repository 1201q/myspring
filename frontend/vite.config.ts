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
      {
        name: "j2-local-preview",
        apply: "serve",
        configureServer(server) {
          // Expose only the packaged, anonymous JSON. Never serve the CSV staging directory.
          server.middlewares.use("/data/report", (req, res, next) => {
            const url = req.url?.split("?")[0];
            if (
              !url ||
              !/^\/\d{4}-\d{2}-\d{2}\/(?:benchmarks|[a-z]+\/(?:region|area|dong)-[a-z0-9]+)\.json$/.test(
                url,
              )
            )
              return next();
            const file = path.join(rootDir, "../build/j2-preview", url);
            if (!fs.existsSync(file)) return next();
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            fs.createReadStream(file).on("error", next).pipe(res);
          });
        },
      },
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
