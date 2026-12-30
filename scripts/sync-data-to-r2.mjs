#!/usr/bin/env node
/**
 * Syncs `frontend/public/data/` to Cloudflare R2 via S3-compatible API (AWS SigV4).
 * Zero external dependencies — uses Node.js built-in `node:crypto` + `fetch`.
 *
 * Usage:
 *   node scripts/sync-data-to-r2.mjs --dry-run
 *   node scripts/sync-data-to-r2.mjs
 *   node scripts/sync-data-to-r2.mjs --source=build/j2-release/2026-12-09 --prefix=data/report/2026-12-09 --concurrency=16
 *   node scripts/sync-data-to-r2.mjs --force
 *   node scripts/sync-data-to-r2.mjs --verify-only
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(REPO_ROOT, "frontend", "public", "data");
const ENV_FILE = path.join(REPO_ROOT, ".env.r2");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const VERIFY_ONLY = args.includes("--verify-only");
const CONCURRENCY = Number(
  (args.find((a) => a.startsWith("--concurrency=")) || "--concurrency=4").split("=")[1],
);
const SOURCE_ARG = args.find((a) => a.startsWith("--source="))?.slice("--source=".length) || "";
const PREFIX_ARG = args.find((a) => a.startsWith("--prefix="))?.slice("--prefix=".length) || "data";
const SOURCE_DIR = SOURCE_ARG ? path.resolve(REPO_ROOT, SOURCE_ARG) : DATA_DIR;
const KEY_PREFIX = PREFIX_ARG.replace(/^\/+|\/+$/g, "");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const fileEnv = loadEnvFile(ENV_FILE);
const getEnv = (k, fallback = "") => (process.env[k] ?? fileEnv[k] ?? fallback).trim();

const IMMUTABLE_CC = "public, max-age=31536000, immutable";
const DEFAULT_CC = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

const IMMUTABLE_PATTERNS = [
  /^data\/(land-price\/202601|land-zones\/korea-20261111)\//,
  /^data\/report\/\d{4}-\d{2}-\d{2}\//,
  /^data\/(dongs|sigungu)\/.*-20261001\.geojson$/,
  /^data\/(regions-20261001\.geojson|place-search-index-20261001\.json|national-commercial-rents-.*\.geojson)$/,
];

function resolveContentType(key) {
  if (key.endsWith(".pmtiles")) return "application/vnd.pmtiles";
  if (key.endsWith(".geojson")) return "application/geo+json; charset=utf-8";
  if (key.endsWith(".json")) return "application/json; charset=utf-8";
  if (key.endsWith(".gz") || key.endsWith(".gzip")) return "application/gzip";
  return "application/octet-stream";
}

function resolveCacheControl(key) {
  return IMMUTABLE_PATTERNS.some((re) => re.test(key)) ? IMMUTABLE_CC : DEFAULT_CC;
}

const EXCLUDED_KEY_PATTERNS = [/^data\/report\/\d{4}-\d{2}-\d{2}\/manifest\.json$/];

function walkDataFiles(dir, prefix = "") {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...walkDataFiles(full, rel));
    } else if (entry.isFile()) {
      if (entry.name.toLowerCase().endsWith(".md")) continue;
      const key = KEY_PREFIX ? `${KEY_PREFIX}/${rel}` : rel;
      if (EXCLUDED_KEY_PATTERNS.some((re) => re.test(key))) continue;
      const stat = fs.statSync(full);
      results.push({
        fullPath: full,
        key,
        size: stat.size,
        contentType: resolveContentType(key),
        cacheControl: resolveCacheControl(key),
      });
    }
  }
  return results.sort((a, b) => a.key.localeCompare(b.key));
}

function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function md5Hex(buf) {
  return crypto.createHash("md5").update(buf).digest("hex");
}

function hmac(key, data) {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function encodeS3Path(p) {
  return p
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

function signS3Request({
  method,
  endpointUrl,
  bucket,
  key,
  accessKeyId,
  secretAccessKey,
  extraHeaders = {},
  payloadHash = "UNSIGNED-PAYLOAD",
}) {
  const url = new URL(endpointUrl);
  const host = url.host;
  const canonicalUri = `/${encodeS3Path(`${bucket}/${key}`)}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";

  const headers = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...extraHeaders,
  };
  const lowerEntries = Object.entries(headers)
    .map(([k, v]) => [k.toLowerCase(), String(v).trim()])
    .sort(([a], [b]) => a.localeCompare(b));

  const canonicalHeaders = lowerEntries.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = lowerEntries.map(([k]) => k).join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders = {};
  for (const [k, v] of lowerEntries) {
    if (k === "host") continue;
    fetchHeaders[k] = v;
  }
  fetchHeaders.authorization = authorization;

  return {
    url: `${url.origin}${canonicalUri}`,
    headers: fetchHeaders,
  };
}

async function headObject(cfg, key) {
  const signed = signS3Request({
    method: "HEAD",
    endpointUrl: cfg.endpoint,
    bucket: cfg.bucket,
    key,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
  });
  const res = await fetch(signed.url, { method: "HEAD", headers: signed.headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`HEAD ${key} failed: HTTP ${res.status}`);
  }
  return {
    etag: (res.headers.get("etag") || "").replace(/"/g, ""),
    size: Number(res.headers.get("content-length") || "-1"),
    cacheControl: res.headers.get("cache-control") || "",
    contentType: res.headers.get("content-type") || "",
  };
}

async function putObject(cfg, file, body) {
  const signed = signS3Request({
    method: "PUT",
    endpointUrl: cfg.endpoint,
    bucket: cfg.bucket,
    key: file.key,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    extraHeaders: {
      "cache-control": file.cacheControl,
      "content-type": file.contentType,
    },
    payloadHash: "UNSIGNED-PAYLOAD",
  });
  const res = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`PUT ${file.key} failed: HTTP ${res.status} ${errText.slice(0, 300)}`);
  }
}

async function verifyPublicOrigin(publicUrl) {
  const base = publicUrl.replace(/\/+$/, "");
  const reportPrefixMatch = KEY_PREFIX.match(/^data\/report\/(\d{4}-\d{2}-\d{2})$/);
  const probes = reportPrefixMatch
    ? [
        { path: `/${KEY_PREFIX}/benchmarks.json` },
        { path: `/${KEY_PREFIX}/seoul/region-seoul.json` },
      ]
    : [
        { path: "/data/land-zones/korea-20261111/land-zones.pmtiles", range: "bytes=0-16383" },
        { path: "/data/land-price/202601/land-price.pmtiles", range: "bytes=0-16383" },
        { path: "/data/sgis-census/sgis-census.pmtiles", range: "bytes=0-16383" },
        { path: "/data/regions-20261001.geojson" },
        { path: "/data/population/seoul.json" },
      ];
  console.log(`\n[Verify] Probing ${base} (2 passes to check cf-cache-status HIT)...`);
  for (const p of probes) {
    const headers = {
      Origin: "https://dongne.town",
      "Accept-Encoding": "br, gzip",
      ...(p.range ? { Range: p.range } : {}),
    };
    const results = [];
    for (const pass of [1, 2]) {
      const t0 = performance.now();
      const res = await fetch(`${base}${p.path}`, { headers });
      await res.arrayBuffer();
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      results.push({
        pass,
        status: res.status,
        ms,
        cfCache: res.headers.get("cf-cache-status"),
        ct: res.headers.get("content-type"),
        ce: res.headers.get("content-encoding"),
        cc: res.headers.get("cache-control"),
        acao: res.headers.get("access-control-allow-origin"),
        cr: res.headers.get("content-range"),
      });
    }
    const [r1, r2] = results;
    console.log(
      `  ${p.path}\n    pass1=${r1.status} ${r1.ms}ms cf=${r1.cfCache} | pass2=${r2.status} ${r2.ms}ms cf=${r2.cfCache}\n    ct=${r2.ct} ce=${r2.ce} acao=${r2.acao} cc="${r2.cc}"${r2.cr ? ` cr="${r2.cr}"` : ""}`,
    );
  }
}

async function main() {
  const publicUrl = getEnv("R2_PUBLIC_URL", "https://data.dongne.town");
  if (VERIFY_ONLY) {
    await verifyPublicOrigin(publicUrl);
    return;
  }

  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Data directory not found: ${SOURCE_DIR}`);
  }
  const files = walkDataFiles(SOURCE_DIR);
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  const immutableCount = files.filter((f) => f.cacheControl === IMMUTABLE_CC).length;
  console.log(
    `[Scan] ${files.length} files (${(totalBytes / 1024 / 1024).toFixed(2)} MB) | immutable=${immutableCount}, swr=${files.length - immutableCount}`,
  );

  if (DRY_RUN) {
    for (const f of files) {
      const tag = f.cacheControl === IMMUTABLE_CC ? "IMMUTABLE" : "SWR      ";
      console.log(`  [${tag}] ${(f.size / 1024).toFixed(1).padStart(9)} KB  ${f.contentType.padEnd(36)}  ${f.key}`);
    }
    return;
  }

  let endpoint = getEnv("R2_ENDPOINT").replace(/\/+$/, "");
  const bucket = getEnv("R2_BUCKET");
  const accessKeyId = getEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = getEnv("R2_SECRET_ACCESS_KEY");

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    console.error(
      `Missing R2 credentials. Copy .env.r2.example to .env.r2 and fill R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.`,
    );
    process.exit(1);
  }
  // Guard against pasting the bucket-scoped endpoint from Cloudflare dashboard
  if (endpoint.endsWith(`/${bucket}`)) {
    endpoint = endpoint.slice(0, -(bucket.length + 1));
  }

  const cfg = { endpoint, bucket, accessKeyId, secretAccessKey };
  let uploaded = 0;
  let skipped = 0;
  let uploadedBytes = 0;
  let idx = 0;
  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= files.length) break;
      const file = files[i];
      const body = fs.readFileSync(file.fullPath);
      const localMd5 = md5Hex(body);

      if (!FORCE) {
        const existing = await headObject(cfg, file.key);
        const normCt = (s) => s.replace(/\s+/g, "").toLowerCase();
        if (
          existing &&
          existing.etag === localMd5 &&
          existing.size === file.size &&
          existing.cacheControl === file.cacheControl &&
          normCt(existing.contentType) === normCt(file.contentType)
        ) {
          skipped++;
          continue;
        }
      }

      const t0 = performance.now();
      await putObject(cfg, file, body);
      uploaded++;
      uploadedBytes += file.size;
      const ms = Math.round(performance.now() - t0);
      console.log(
        `  [PUT ${uploaded + skipped}/${files.length}] ${file.key} (${(file.size / 1024 / 1024).toFixed(2)} MB, ${ms}ms)`,
      );
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, () => worker()));
  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `\n[Done] uploaded=${uploaded} (${(uploadedBytes / 1024 / 1024).toFixed(2)} MB), skipped=${skipped}, total=${files.length} in ${elapsedSec}s`,
  );

  if (publicUrl) {
    await verifyPublicOrigin(publicUrl);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
