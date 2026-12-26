#!/usr/bin/env node
/**
 * Syncs current 16-region playback binaries (`events-{version}.bin` and 2-tier
 * `events-recent-{version}.bin`) to Cloudflare R2 with Brotli pre-compression
 * (`Content-Encoding: br`, `Cache-Control: public, max-age=31536000, immutable`).
 *
 * Reads credentials from `.env.r2` (or env vars).
 *
 * Usage:
 *   node scripts/sync-playback-to-r2.mjs
 *   node scripts/sync-playback-to-r2.mjs --force
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const ENV_FILE = path.join(REPO_ROOT, ".env.r2");

const args = process.argv.slice(2);
const FORCE = args.includes("--force");
const API_BASE = (
  args.find((a) => a.startsWith("--api-base="))?.split("=")[1] || "https://dongne.town"
).replace(/\/+$/, "");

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
const CONTENT_TYPE = "application/octet-stream";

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
  if (!res.ok) throw new Error(`HEAD ${key} failed: HTTP ${res.status}`);
  return {
    etag: (res.headers.get("etag") || "").replace(/"/g, ""),
    size: Number(res.headers.get("content-length") || "-1"),
    encoding: (res.headers.get("content-encoding") || "").toLowerCase(),
    cacheControl: res.headers.get("cache-control") || "",
  };
}

async function putCompressedBinary(cfg, key, compressedBuf) {
  const localMd5 = md5Hex(compressedBuf);
  if (!FORCE) {
    const existing = await headObject(cfg, key);
    if (
      existing &&
      existing.etag === localMd5 &&
      existing.size === compressedBuf.length &&
      existing.encoding === "br" &&
      existing.cacheControl === IMMUTABLE_CC
    ) {
      return { uploaded: false };
    }
  }
  const signed = signS3Request({
    method: "PUT",
    endpointUrl: cfg.endpoint,
    bucket: cfg.bucket,
    key,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    extraHeaders: {
      "cache-control": IMMUTABLE_CC,
      "content-encoding": "br",
      "content-type": CONTENT_TYPE,
    },
    payloadHash: "UNSIGNED-PAYLOAD",
  });
  const res = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: compressedBuf,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`PUT ${key} failed: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  return { uploaded: true };
}

function sliceRecentRecords(rawBuf, recentMinMonth) {
  const dv = new DataView(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
  let count = 0;
  for (let p = 0; p < rawBuf.byteLength; p += 16) {
    if (dv.getUint16(p + 8, true) >= recentMinMonth) count++;
  }
  const out = Buffer.allocUnsafe(count * 16);
  let wp = 0;
  for (let p = 0; p < rawBuf.byteLength; p += 16) {
    if (dv.getUint16(p + 8, true) >= recentMinMonth) {
      rawBuf.copy(out, wp, p, p + 16);
      wp += 16;
    }
  }
  return { buf: out, count };
}

function expectedHistogramRecentCount(manifest, recentMinMonth) {
  const cats = manifest.categories.length;
  let sum = 0;
  for (let m = recentMinMonth; m <= manifest.maxMonth; m++) {
    const offset = (m - manifest.minMonth) * 2 * cats;
    for (let i = 0; i < 2 * cats; i++) {
      sum += manifest.monthlyCounts[offset + i] || 0;
    }
  }
  return sum;
}

async function main() {
  let endpoint = getEnv("R2_ENDPOINT").replace(/\/+$/, "");
  const bucket = getEnv("R2_BUCKET");
  const accessKeyId = getEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = getEnv("R2_SECRET_ACCESS_KEY");
  const publicUrl = getEnv("R2_PUBLIC_URL", "https://data.dongne.town").replace(/\/+$/, "");

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    console.error("Missing R2 credentials in .env.r2");
    process.exit(1);
  }
  if (endpoint.endsWith(`/${bucket}`)) endpoint = endpoint.slice(0, -(bucket.length + 1));
  const cfg = { endpoint, bucket, accessKeyId, secretAccessKey };

  const { regions } = await (
    await fetch(`${API_BASE}/api/v1/map/playback/national/regions`)
  ).json();

  let totalRawFull = 0;
  let totalBrFull = 0;
  let totalRawRecent = 0;
  let totalBrRecent = 0;
  let uploadedFiles = 0;
  let skippedFiles = 0;

  for (const r of regions) {
    const manifest = await (
      await fetch(`${API_BASE}/api/v1/map/playback/national/${r.id}/manifest.json`, {
        cache: "no-store",
      })
    ).json();
    const binUrl = manifest.binaryUrl.startsWith("http")
      ? manifest.binaryUrl
      : `${API_BASE}${manifest.binaryUrl}`;
    const binRes = await fetch(binUrl, { headers: { "Accept-Encoding": "br, gzip" } });
    if (!binRes.ok) throw new Error(`Fetch ${binUrl} failed: HTTP ${binRes.status}`);
    const rawFull = Buffer.from(await binRes.arrayBuffer());
    if (rawFull.byteLength !== manifest.count * 16) {
      throw new Error(`${r.id}: expected ${manifest.count * 16} bytes, got ${rawFull.byteLength}`);
    }

    const lastComplete = manifest.completeThroughMonth ?? manifest.maxMonth;
    const recentMinMonth = Math.max(manifest.minMonth, lastComplete - 11);
    const { buf: rawRecent, count: recentCount } = sliceRecentRecords(rawFull, recentMinMonth);
    const expectedCount = expectedHistogramRecentCount(manifest, recentMinMonth);
    if (recentCount !== expectedCount) {
      throw new Error(
        `${r.id}: recent count mismatch (records=${recentCount}, histogram=${expectedCount})`,
      );
    }

    const brFull = zlib.brotliCompressSync(rawFull, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
    });
    const brRecent = zlib.brotliCompressSync(rawRecent, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
    });

    const fullKey = `data/playback/national/${r.id}/events-${manifest.version}.bin`;
    const recentKey = `data/playback/national/${r.id}/events-recent-${manifest.version}.bin`;

    const [fRes, rRes] = await Promise.all([
      putCompressedBinary(cfg, fullKey, brFull),
      putCompressedBinary(cfg, recentKey, brRecent),
    ]);
    if (fRes.uploaded) uploadedFiles++;
    else skippedFiles++;
    if (rRes.uploaded) uploadedFiles++;
    else skippedFiles++;

    totalRawFull += rawFull.byteLength;
    totalBrFull += brFull.byteLength;
    totalRawRecent += rawRecent.byteLength;
    totalBrRecent += brRecent.byteLength;

    console.log(
      `  ${r.id.padEnd(15)} v=${manifest.version} full=${(rawFull.byteLength / 1048576).toFixed(2).padStart(5)}MB(br ${(brFull.byteLength / 1048576).toFixed(2).padStart(4)}MB) | recent=${(rawRecent.byteLength / 1024).toFixed(0).padStart(4)}KB(br ${(brRecent.byteLength / 1024).toFixed(0).padStart(3)}KB, ${recentCount} evts) [-${((1 - brRecent.byteLength / brFull.byteLength) * 100).toFixed(1)}%]`,
    );
  }

  console.log(
    `\n[Done] 16 regions (32 binaries): uploaded=${uploadedFiles}, skipped=${skippedFiles}\n` +
      `  Full   : ${(totalRawFull / 1048576).toFixed(2)} MB raw -> ${(totalBrFull / 1048576).toFixed(2)} MB br\n` +
      `  Recent : ${(totalRawRecent / 1048576).toFixed(2)} MB raw -> ${(totalBrRecent / 1048576).toFixed(2)} MB br (-${((1 - totalBrRecent / totalBrFull) * 100).toFixed(1)}% vs full br)`,
  );

  // Verify Gyeonggi recent + full on Cloudflare R2 CDN (2 passes for HIT)
  const ggManifest = await (
    await fetch(`${API_BASE}/api/v1/map/playback/national/gyeonggi/manifest.json`)
  ).json();
  for (const name of [
    `events-recent-${ggManifest.version}.bin`,
    `events-${ggManifest.version}.bin`,
  ]) {
    const u = `${publicUrl}/data/playback/national/gyeonggi/${name}`;
    for (const pass of [1, 2]) {
      const t0 = performance.now();
      const res = await fetch(u, {
        headers: { Origin: "https://dongne.town", "Accept-Encoding": "br, gzip" },
      });
      const buf = await res.arrayBuffer();
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      if (pass === 2) {
        console.log(
          `[Verify] ${name}: status=${res.status} ${ms}ms decoded=${(buf.byteLength / 1024).toFixed(1)}KB cf=${res.headers.get("cf-cache-status")} ce=${res.headers.get("content-encoding")} cc="${res.headers.get("cache-control")}" acao=${res.headers.get("access-control-allow-origin")}`,
        );
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
