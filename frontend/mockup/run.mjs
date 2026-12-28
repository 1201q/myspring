import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build, createServer } from "vite";
import react from "@vitejs/plugin-react";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const regions = ["seoul", "gyeonggi", "busan"];
const data = (path) => JSON.parse(read(`../public/data/${path}`));
const index = data("place-search-index-20261001.json");
const sample = {
  version: index.version,
  regions: index.regions.filter(([id]) => regions.includes(id)),
  areas: index.areas.filter(([id]) => regions.includes(id)),
  dongs: index.dongs.filter(([id]) => regions.includes(id)),
};
const geometry = Object.fromEntries(
  regions.map((id) => [
    id,
    {
      boundaries: data(`dongs/${id}-20261001.geojson`),
      sigunguData: data(`sigungu/${id}-20261001.geojson`),
    },
  ]),
);

const config = {
  root,
  configFile: false,
  publicDir: false,
  resolve: {
    alias: [{ find: /^(?:\.\.\/)+lib\/fetchJson\.ts$/, replacement: root + "mockup/search.ts" }],
  },
  plugins: [
    react(),
    {
      name: "mockup-data",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/index.css")) {
          return source.replace("pretendardvariable-dynamic-subset.css", "pretendardvariable.css");
        }
      },
      resolveId(id) {
        if (id === "virtual:sample") return "\0" + id;
      },
      load(id) {
        if (id === "\0virtual:sample") {
          return `export const index = ${JSON.stringify(sample)};
                  export const geometry = ${JSON.stringify(geometry)};`;
        }
      },
    },
  ],
};

if (process.argv.includes("--dev")) {
  const server = await createServer({
    ...config,
    server: { host: "127.0.0.1", port: 5174, open: "/mockup/" },
  });
  await server.listen();
  server.printUrls();
  console.log("디자인 목업 /mockup/");
} else {
  // 한 파일로 열 수 있도록 모듈과 CSS를 HTML에 넣고 실험용 CSS는 외부에 둔다.
  const { output } = await build({
    ...config,
    build: {
      write: false,
      cssCodeSplit: false,
      assetsInlineLimit: Infinity,
      rolldownOptions: {
        input: root + "mockup/main.tsx",
        output: { format: "iife" },
      },
    },
  });
  const js = output.find((item) => item.type === "chunk").code;
  const css = output.find((item) => item.fileName.endsWith(".css")).source;
  const html = read("index.html")
    .replace(/<script>\s*if \(location\.protocol.*?\s*<\/script>/, "")
    .replace("<link", () => `<style>${css}</style>\n    <link`)
    .replace(
      /<script type="module".*<\/script>/,
      () => `<script>${js.replaceAll("</script", "<\\/script")}</script>`,
    );
  writeFileSync(new URL("preview.html", import.meta.url), html);
  console.log("mockup/preview.html");
}
