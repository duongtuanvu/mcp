import { inflateRawSync } from 'node:zlib';
import { safeRelativePath } from './safe-files.mjs';

const MAX_FILE = 512 * 1024 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
const crcTable = Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
  return i >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// Validate central and local headers before extracting. ZIP64 and encryption fail closed.
export function readUpdateArchive(zip) {
  if (zip.length > 1024 * 1024 * 1024) throw Error('ZIP_TOO_LARGE');
  let end = -1;
  for (let p = zip.length - 22; p >= Math.max(0, zip.length - 65557); p--) {
    if (zip.readUInt32LE(p) === 0x06054b50 && p + 22 + zip.readUInt16LE(p + 20) === zip.length) { end = p; break; }
  }
  if (end < 0) throw Error('ZIP_INVALID');
  const count = zip.readUInt16LE(end + 10), size = zip.readUInt32LE(end + 12), start = zip.readUInt32LE(end + 16);
  if (zip.readUInt32LE(end + 4) !== 0 || zip.readUInt16LE(end + 8) !== count || !count || count > 50000 || start + size !== end) throw Error('ZIP_LAYOUT_INVALID');
  const files = new Map(), names = new Set(), ranges = [];
  let p = start, total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || zip.readUInt32LE(p) !== 0x02014b50) throw Error('ZIP_HEADER_INVALID');
    const flags = zip.readUInt16LE(p + 8), method = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16), compressed = zip.readUInt32LE(p + 20), expanded = zip.readUInt32LE(p + 24);
    const nl = zip.readUInt16LE(p + 28), el = zip.readUInt16LE(p + 30), cl = zip.readUInt16LE(p + 32);
    const mode = zip.readUInt32LE(p + 38) >>> 16, offset = zip.readUInt32LE(p + 42);
    if (p + 46 + nl + el + cl > end || flags & 1 || ![0, 8].includes(method) || zip.readUInt16LE(p + 34) !== 0 || [compressed, expanded, offset].includes(0xffffffff)) throw Error('ZIP_UNSUPPORTED');
    const rawName = zip.subarray(p + 46, p + 46 + nl);
    const name = new TextDecoder('utf-8', { fatal: true }).decode(rawName);
    const directory = name.endsWith('/');
    const rel = safeRelativePath(directory ? name.slice(0, -1) : name);
    const key = rel.toLowerCase();
    if (names.has(key)) throw Error('ZIP_DUPLICATE_PATH');
    names.add(key);
    if ((mode & 0xf000) && (mode & 0xf000) !== (directory ? 0x4000 : 0x8000)) throw Error('ZIP_LINK_FORBIDDEN');
    total += expanded;
    if (expanded > MAX_FILE || total > MAX_TOTAL || expanded > Math.max(1024 * 1024, compressed * 200)) throw Error('ZIP_BOMB');
    if (offset + 30 > start || zip.readUInt32LE(offset) !== 0x04034b50 || zip.readUInt16LE(offset + 6) !== flags || zip.readUInt16LE(offset + 8) !== method) throw Error('ZIP_LOCAL_HEADER_INVALID');
    const localNameLength = zip.readUInt16LE(offset + 26), localExtraLength = zip.readUInt16LE(offset + 28);
    if (!zip.subarray(offset + 30, offset + 30 + localNameLength).equals(rawName)) throw Error('ZIP_NAME_MISMATCH');
    const dataStart = offset + 30 + localNameLength + localExtraLength, dataEnd = dataStart + compressed;
    if (dataEnd > start || ranges.some(([a, b]) => offset < b && dataEnd > a)) throw Error('ZIP_OVERLAP');
    ranges.push([offset, dataEnd]);
    const packed = zip.subarray(dataStart, dataEnd);
    const bytes = method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: Math.max(1, expanded) });
    if (bytes.length !== expanded || crc32(bytes) !== crc || (directory && bytes.length)) throw Error('ZIP_CONTENT_INVALID');
    if (!directory) files.set(rel, bytes);
    p += 46 + nl + el + cl;
  }
  if (p !== end) throw Error('ZIP_DIRECTORY_INVALID');
  const fileNames = new Set([...files.keys()].map(f => f.toLowerCase()));
  for (const name of files.keys()) {
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) if (fileNames.has(parts.slice(0, i).join('/').toLowerCase())) throw Error('ZIP_PATH_CONFLICT');
  }
  return files;
}
