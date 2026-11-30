import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-korail-ridership",
      configureServer(server) {
        for (const route of ["donghae", "daegyeong", "seoul"]) {
          const filename = `${route}-ridership.local.json`;
          server.middlewares.use(`/data/subway/${filename}`, async (_req, res) => {
            try {
              const data = await readFile(new URL(`../data/${filename}`, import.meta.url));
              res.setHeader("Content-Type", "application/json; charset=utf-8");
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
