import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pmtiles = require(path.resolve("frontend/node_modules/pmtiles"));
const { zxyToTileId } = pmtiles;

const HEADER_SIZE = 127;
const MAX_ROOT_AND_META = 16384; // PMTiles v3 initial fetch window

function writeVarint(buf, value) {
  let v = BigInt(value);
  while (v >= 0x80n) {
    buf.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  buf.push(Number(v));
}

function serializeDirectory(entries) {
  const out = [];
  writeVarint(out, entries.length);

  let lastId = 0n;
  for (const e of entries) {
    const id = BigInt(e.tileId);
    writeVarint(out, id - lastId);
    lastId = id;
  }
  for (const e of entries) {
    writeVarint(out, e.runLength);
  }
  for (const e of entries) {
    writeVarint(out, e.length);
  }
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (i > 0 && e.offset === entries[i - 1].offset + entries[i - 1].length) {
      writeVarint(out, 0);
    } else {
      writeVarint(out, e.offset + 1);
    }
  }
  return zlib.gzipSync(Buffer.from(out), { level: 9 });
}

function buildRootAndLeaves(entries, metadataLength) {
  const maxRootBytes = Math.max(256, MAX_ROOT_AND_META - HEADER_SIZE - metadataLength);
  const directRoot = serializeDirectory(entries);
  if (directRoot.length <= maxRootBytes) {
    return { rootBytes: directRoot, leafBytes: Buffer.alloc(0) };
  }

  // Split entries into fixed-size leaf chunks until root directory fits in 16KB window
  for (let leafSize = 4096; leafSize >= 64; leafSize = Math.floor(leafSize / 2)) {
    const rootEntries = [];
    const leafChunks = [];
    let leafOffset = 0;
    for (let i = 0; i < entries.length; i += leafSize) {
      const slice = entries.slice(i, i + leafSize);
      const gz = serializeDirectory(slice);
      rootEntries.push({
        tileId: slice[0].tileId,
        offset: leafOffset,
        length: gz.length,
        runLength: 0,
      });
      leafChunks.push(gz);
      leafOffset += gz.length;
    }
    const rootBytes = serializeDirectory(rootEntries);
    if (rootBytes.length <= maxRootBytes || leafSize === 64) {
      return { rootBytes, leafBytes: Buffer.concat(leafChunks) };
    }
  }
  throw new Error("Failed to pack PMTiles root directory");
}

function writeHeader({
  rootOffset,
  rootLength,
  metaOffset,
  metaLength,
  leafOffset,
  leafLength,
  dataOffset,
  dataLength,
  numAddressedTiles,
  numTileEntries,
  numTileContents,
  minZoom,
  maxZoom,
  bounds,
  center,
}) {
  const h = Buffer.alloc(HEADER_SIZE);
  h.write("PMTiles", 0, "ascii");
  h.writeUInt8(3, 7); // spec version 3
  h.writeBigUInt64LE(BigInt(rootOffset), 8);
  h.writeBigUInt64LE(BigInt(rootLength), 16);
  h.writeBigUInt64LE(BigInt(metaOffset), 24);
  h.writeBigUInt64LE(BigInt(metaLength), 32);
  h.writeBigUInt64LE(BigInt(leafOffset), 40);
  h.writeBigUInt64LE(BigInt(leafLength), 48);
  h.writeBigUInt64LE(BigInt(dataOffset), 56);
  h.writeBigUInt64LE(BigInt(dataLength), 64);
  h.writeBigUInt64LE(BigInt(numAddressedTiles), 72);
  h.writeBigUInt64LE(BigInt(numTileEntries), 80);
  h.writeBigUInt64LE(BigInt(numTileContents), 88);
  h.writeUInt8(1, 96); // clustered = true
  h.writeUInt8(2, 97); // internal_compression = gzip
  h.writeUInt8(2, 98); // tile_compression = gzip
  h.writeUInt8(1, 99); // tile_type = MVT
  h.writeUInt8(minZoom, 100);
  h.writeUInt8(maxZoom, 101);
  h.writeInt32LE(Math.round(bounds[0] * 1e7), 102);
  h.writeInt32LE(Math.round(bounds[1] * 1e7), 106);
  h.writeInt32LE(Math.round(bounds[2] * 1e7), 110);
  h.writeInt32LE(Math.round(bounds[3] * 1e7), 114);
  h.writeUInt8(center[2], 118);
  h.writeInt32LE(Math.round(center[0] * 1e7), 119);
  h.writeInt32LE(Math.round(center[1] * 1e7), 123);
  return h;
}

/**
 * Writes a standard PMTiles v3 MVT archive (Hilbert-sorted, deduplicated, gzipped).
 *
 * @param {object} opts
 * @param {string} opts.outPath
 * @param {Array<{z:number, x:number, y:number, data:Buffer|Uint8Array}>} opts.tiles - Raw (uncompressed) MVT buffers
 * @param {object} opts.metadata - TileJSON metadata (vector_layers, name, attribution, etc.)
 * @param {[number, number, number, number]} opts.bounds - [west, south, east, north]
 * @param {[number, number, number]} opts.center - [lon, lat, zoom]
 * @param {number} opts.minZoom
 * @param {number} opts.maxZoom
 */
export function writePmTilesArchive({
  outPath,
  tiles,
  metadata,
  bounds,
  center,
  minZoom,
  maxZoom,
  preCompressed = false,
}) {
  // 1. Sort by Hilbert TileID ascending
  const indexed = tiles.map((t) => ({
    tileId: zxyToTileId(t.z, t.x, t.y),
    data: t.data,
  }));
  indexed.sort((a, b) => (a.tileId < b.tileId ? -1 : a.tileId > b.tileId ? 1 : 0));

  // 2. Gzip (unless preCompressed) + deduplicate identical tiles, run-length encode adjacent duplicates
  const hashToSlot = new Map();
  const uniqueBuffers = [];
  let dataOffsetCursor = 0;
  const entries = [];

  for (const item of indexed) {
    const gz = preCompressed ? item.data : zlib.gzipSync(item.data, { level: 9 });
    const hash = crypto.createHash("sha256").update(gz).digest("base64");
    let slot = hashToSlot.get(hash);
    if (!slot) {
      slot = { offset: dataOffsetCursor, length: gz.length };
      hashToSlot.set(hash, slot);
      uniqueBuffers.push(gz);
      dataOffsetCursor += gz.length;
    }

    const prev = entries[entries.length - 1];
    if (
      prev &&
      prev.offset === slot.offset &&
      prev.length === slot.length &&
      prev.tileId + prev.runLength === item.tileId
    ) {
      prev.runLength++;
    } else {
      entries.push({
        tileId: item.tileId,
        offset: slot.offset,
        length: slot.length,
        runLength: 1,
      });
    }
  }

  // 3. Serialize metadata + root/leaf directories
  const metaBytes = zlib.gzipSync(Buffer.from(JSON.stringify(metadata), "utf8"), { level: 9 });
  const { rootBytes, leafBytes } = buildRootAndLeaves(entries, metaBytes.length);

  const rootOffset = HEADER_SIZE;
  const metaOffset = rootOffset + rootBytes.length;
  const leafOffset = metaOffset + metaBytes.length;
  const dataOffset = leafOffset + leafBytes.length;

  const header = writeHeader({
    rootOffset,
    rootLength: rootBytes.length,
    metaOffset,
    metaLength: metaBytes.length,
    leafOffset,
    leafLength: leafBytes.length,
    dataOffset,
    dataLength: dataOffsetCursor,
    numAddressedTiles: indexed.length,
    numTileEntries: entries.length,
    numTileContents: uniqueBuffers.length,
    minZoom,
    maxZoom,
    bounds,
    center,
  });

  // 4. Write single file atomically
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const fd = fs.openSync(outPath, "w");
  try {
    fs.writeSync(fd, header);
    fs.writeSync(fd, rootBytes);
    fs.writeSync(fd, metaBytes);
    if (leafBytes.length > 0) fs.writeSync(fd, leafBytes);
    for (const buf of uniqueBuffers) {
      fs.writeSync(fd, buf);
    }
  } finally {
    fs.closeSync(fd);
  }

  return {
    outPath,
    totalBytes: dataOffset + dataOffsetCursor,
    addressedTiles: indexed.length,
    tileEntries: entries.length,
    uniqueTileContents: uniqueBuffers.length,
    rootDirBytes: rootBytes.length,
    leafDirBytes: leafBytes.length,
    metaBytes: metaBytes.length,
  };
}
