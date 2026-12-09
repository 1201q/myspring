import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-map-data",
      configureServer(server) {
        const files = {
          "/data/subway/donghae-ridership.local.json": "donghae-ridership.local.json",
          "/data/subway/daegyeong-ridership.local.json": "daegyeong-ridership.local.json",
          "/data/subway/seoul-ridership.local.json": "seoul-ridership.local.json",
          "/data/culture-facilities.local.geojson": "culture-facilities.local.geojson",
        };
        for (const [route, filename] of Object.entries(files)) {
          server.middlewares.use(route, async (_req, res) => {
            try {
              const data = await readFile(new URL(`../data/${filename}`, import.meta.url));
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              if (filename.endsWith(".geojson")) res.setHeader("Cache-Control", "no-store");
              res.end(data);
            } catch (error) {
              res.statusCode = (error as NodeJS.ErrnoException).code === "ENOENT" ? 404 : 500;
              res.end();
            }
          });
        }
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
});
