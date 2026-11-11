import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

function colIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function readZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return null;
  const minOffset = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset + cdSize > buf.length) return null;
  const entries = new Map();
  let ptr = cdOffset;
  for (let i = 0; i < totalEntries && ptr + 46 <= cdOffset + cdSize; i++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) return null;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) return null;
    entries.set(name, { method, compSize, uncompSize, slice: buf.subarray(dataStart, dataEnd) });
  }
  return entries;
}

function readZipText(entries, name) {
  const entry = entries.get(name);
  if (!entry) return null;
  const out = entry.method === 0
    ? entry.slice
    : (entry.method === 8 ? zlib.inflateRawSync(entry.slice) : null);
  if (!out || out.length !== entry.uncompSize) throw new Error(`ZIP_ENTRY_CORRUPT:${name}`);
  return out.toString('utf8');
}

function parseRels(xml, baseDir) {
  const map = new Map();
  const re = /<Relationship\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1];
    const id = attrs.match(/\bId="([^"]+)"/)?.[1];
    const target = attrs.match(/\bTarget="([^"]+)"/)?.[1];
    const mode = attrs.match(/\bTargetMode="([^"]+)"/)?.[1];
    if (!id || !target || mode === 'External') continue;
    const resolved = target.startsWith('/')
      ? target.replace(/^\/+/, '')
      : path.posix.normalize(path.posix.join(baseDir, target));
    map.set(id, resolved);
  }
  return map;
}

export function verifyXlsxIntegrity(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 100) return { ok: false, reason: 'xlsx_empty_or_missing' };
    const entries = readZipEntries(fs.readFileSync(filePath));
    if (!entries) return { ok: false, reason: 'xlsx_invalid_zip' };
    for (const req of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels']) {
      const content = readZipText(entries, req);
      if (!content || !content.includes('<')) return { ok: false, reason: `xlsx_missing_part:${req}` };
    }
    const wbXml = readZipText(entries, 'xl/workbook.xml');
    const wbRels = parseRels(readZipText(entries, 'xl/_rels/workbook.xml.rels'), 'xl');
    const sheetTags = [...wbXml.matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)];
    if (sheetTags.length === 0) return { ok: false, reason: 'xlsx_no_sheets' };
    const sheetPaths = [];
    for (const tag of sheetTags) {
      const rid = tag[1].match(/\br:id="([^"]+)"/)?.[1] || tag[1].match(/\bid="([^"]+)"/)?.[1];
      const target = rid ? wbRels.get(rid) : null;
      if (!target || !entries.has(target)) return { ok: false, reason: `xlsx_missing_sheet_target:${rid || 'unknown'}` };
      sheetPaths.push(target);
    }
    for (const sheetPath of sheetPaths) {
      const sheetXml = readZipText(entries, sheetPath);
      const stripped = sheetXml.replace(/<(?:\w+:)?customSheetViews\b[\s\S]*?<\/(?:\w+:)?customSheetViews>/g, '');
      const hasWorksheetAutoFilter = /<(?:\w+:)?autoFilter\b/.test(stripped);
      const tableRefs = [...sheetXml.matchAll(/<(?:\w+:)?tablePart\b[^>]*?\br:id="([^"]+)"/g)].map(m => m[1]);
      const drawingRefs = [...sheetXml.matchAll(/<(?:\w+:)?drawing\b[^>]*?\br:id="([^"]+)"/g)].map(m => m[1]);
      if (tableRefs.length === 0 && drawingRefs.length === 0) continue;
      const relPath = path.posix.join(path.posix.dirname(sheetPath), '_rels', `${path.posix.basename(sheetPath)}.rels`);
      const relXml = readZipText(entries, relPath);
      if (!relXml) return { ok: false, reason: `xlsx_missing_sheet_rels:${relPath}` };
      const sheetRels = parseRels(relXml, path.posix.dirname(sheetPath));
      for (const drId of drawingRefs) {
        const drTarget = sheetRels.get(drId);
        if (!drTarget || !entries.has(drTarget)) return { ok: false, reason: `xlsx_missing_drawing:${drId}` };
        readZipText(entries, drTarget);
      }
      for (const tId of tableRefs) {
        const tTarget = sheetRels.get(tId);
        if (!tTarget || !entries.has(tTarget)) return { ok: false, reason: `xlsx_missing_table:${tId}` };
        const tableXml = readZipText(entries, tTarget);
        const rootAttrs = tableXml.match(/<(?:\w+:)?table\b([^>]*?)>/)?.[1] || '';
        const ref = rootAttrs.match(/\bref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/i);
        if (!ref) return { ok: false, reason: `xlsx_invalid_table_ref:${tTarget}` };
        const expectedCols = colIndex(ref[3]) - colIndex(ref[1]) + 1;
        const colNames = [...tableXml.matchAll(/<(?:\w+:)?tableColumn\b([^>]*?)\/?>/g)]
          .map(m => (m[1].match(/\bname="([^"]*)"/)?.[1] || '').trim());
        const uniqueCols = new Set(colNames.filter(Boolean).map(c => c.toLowerCase()));
        if (expectedCols < 1 || colNames.length !== expectedCols || uniqueCols.size !== expectedCols) {
          return { ok: false, reason: `xlsx_invalid_table_columns:${tTarget}` };
        }
        const hasTableAutoFilter = /<(?:\w+:)?autoFilter\b/.test(tableXml);
        if (hasWorksheetAutoFilter && hasTableAutoFilter) {
          return { ok: false, reason: 'xlsx_table_autofilter_conflict', part: tTarget };
        }
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: `xlsx_corrupt:${err?.message || 'unknown'}` };
  }
}

export function runPostVerify(job) {
  const verify = job?.verify;
  const checks = [];
  if (verify && typeof verify === 'object') {
    if (verify.fileMustExist) {
      const ok = fs.existsSync(verify.fileMustExist);
      checks.push({ type: 'file_exists', path: verify.fileMustExist, ok });
      if (ok && /\.xlsx$/i.test(verify.fileMustExist)) {
        const res = verifyXlsxIntegrity(verify.fileMustExist);
        checks.push({ type: 'xlsx_integrity', path: verify.fileMustExist, ok: res.ok, reason: res.reason || null });
      }
    }
    if (verify.fileContains && verify.fileMustExist) {
      const text = fs.existsSync(verify.fileMustExist)
        ? fs.readFileSync(verify.fileMustExist, 'utf8')
        : '';
      const ok = text.includes(verify.fileContains);
      checks.push({ type: 'file_contains', needle: verify.fileContains, ok });
    }
    if (verify.sha256 && verify.fileMustExist && fs.existsSync(verify.fileMustExist)) {
      const hash = createHash('sha256').update(fs.readFileSync(verify.fileMustExist)).digest('hex');
      const ok = hash === verify.sha256;
      checks.push({ type: 'sha256', expected: verify.sha256, actual: hash, ok });
    }
  }
  if (typeof job?.workspace === 'string' && typeof job?.jobId === 'string' && /^[0-9a-f-]{36}$/i.test(job.jobId)) {
    const outDir = path.join(job.workspace, 'outputs', job.jobId);
    if (fs.existsSync(outDir) && fs.statSync(outDir).isDirectory()) {
      for (const name of fs.readdirSync(outDir).sort()) {
        if (name.startsWith('.')) continue;
        const full = path.join(outDir, name);
        const st = fs.lstatSync(full);
        if (!st.isFile() || st.isSymbolicLink() || st.size < 1) {
          checks.push({ type: 'output_file_valid', path: full, ok: false });
          continue;
        }
        if (/\.xlsx$/i.test(name)) {
          const res = verifyXlsxIntegrity(full);
          checks.push({ type: 'xlsx_integrity', path: full, ok: res.ok, reason: res.reason || null });
        }
      }
    }
  }
  const ok = checks.every((c) => c.ok);
  return { ok, checks };
}
