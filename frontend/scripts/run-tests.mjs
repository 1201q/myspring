import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = fileURLToPath(new URL("..", import.meta.url));
const srcDir = path.join(frontendDir, "src");

const rawArgs = process.argv.slice(2);
const dataOnly = rawArgs.includes("--data");
const extraArgs = rawArgs.filter((arg) => arg !== "--data");

function collectTests(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTests(full, acc);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".test.mjs")) continue;
    const isDataTest = entry.name.endsWith(".data.test.mjs");
    if (dataOnly ? isDataTest : !isDataTest) {
      acc.push(path.relative(frontendDir, full));
    }
  }
  return acc;
}

const files = collectTests(srcDir).sort();
if (files.length === 0) {
  console.error(`No ${dataOnly ? "data " : ""}test files found under src/.`);
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...extraArgs, ...files], {
  cwd: frontendDir,
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
