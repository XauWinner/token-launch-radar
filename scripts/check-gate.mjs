// Local gate checker: replays the seven sealed-scorer rows against an /output directory
// plus the no-network scan, using only Node's standard library. Run from the entry root:
//   node scripts/check-gate.mjs out
// Exit 0 when every row passes, 1 otherwise. It reads the snapshot only to check slug
// membership and watchlist coverage.
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'out';
const snapPath = process.argv[3] ?? '../kit/input/snapshot.json';
let snapshot;
try {
  snapshot = JSON.parse(readFileSync(snapPath, 'utf8'));
} catch (e) {
  console.log(`FAIL snapshot: cannot read ${snapPath}: ${e.message}`);
  console.log('GATE: 1 FAILING');
  process.exit(1);
}
const slugs = new Set(snapshot.protocols.map((p) => p.slug));
const watchlist = snapshot.watchlist;

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${detail}`);
}

const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const HTTP_IN_ATTR = /(?:href|src|action|poster|background|cite|data|formaction|manifest|poster)\s*=\s*["']https?:\/\//i;
const HTTP_ANY = /https?:\/\//;

// 1. dashboard_files
{
  const dir = join(out, 'dashboard');
  const files = [];
  let bytes = 0;
  let bad = null;
  const walk = (d, rel) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      const r = rel ? `${rel}/${e}` : e;
      const st = lstatSync(p);
      if (st.isDirectory()) {
        if (e.startsWith('.')) bad = `${r} is a dot-directory`;
        else walk(p, r);
      } else if (st.isFile()) {
        if (!PLAIN_NAME.test(e)) bad = `${r}: bad file name`;
        files.push(r);
        bytes += st.size;
      } else bad = `${r} is not a regular file`;
    }
  };
  if (!existsSync(dir)) bad = 'dashboard/ is missing';
  else walk(dir, '');
  const hasHtml = files.some((f) => f === 'index.html');
  const hasCss = files.some((f) => f.endsWith('.css'));
  const hasJs = files.some((f) => f.endsWith('.js'));
  let net = null;
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    if (f.endsWith('.html') && HTTP_IN_ATTR.test(text)) { net = `${f}: http(s) in an HTML attribute`; break; }
    if ((f.endsWith('.css') || f.endsWith('.js')) && HTTP_ANY.test(text)) { net = `${f}: http(s) address in ${f.endsWith('.css') ? 'CSS' : 'JS'}`; break; }
    if (f.endsWith('.html')) {
      const styleBodies = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
      if (styleBodies.some((b) => HTTP_ANY.test(b))) { net = `${f}: http(s) in a <style> body`; break; }
      const inline = [...text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
      if (inline.some((b) => /\b(?:import|require|from)\s*\(?\s*['"]https?:\/\//.test(b))) { net = `${f}: http(s) import in inline script`; break; }
    }
  }
  check('dashboard_files', hasHtml && hasCss && hasJs && files.length <= 400 && bytes <= 4_194_304 && !bad && !net,
    `${files.length} files, ${bytes} bytes, html=${hasHtml} css=${hasCss} js=${hasJs}${bad ? `, ${bad}` : ''}${net ? `, ${net}` : ''}`);
}

// 2. board_file + 3. sorted_by_value + 4. coverage + 5. farm_steps
try {
  const boardPath = join(out, 'board.json');
  const size = statSync(boardPath).size;
  const raw = JSON.parse(readFileSync(boardPath, 'utf8'));
  const rows = Array.isArray(raw) ? raw : raw.rows;
  let boardOk = true;
  let boardDetail = `${rows.length} rows, ${size} bytes`;
  if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000 || size > 8_388_608) { boardOk = false; boardDetail += ' (count/size out of range)'; }
  const seen = new Set();
  for (const r of rows) {
    if (!slugs.has(r.slug)) { boardOk = false; boardDetail += ` (unknown slug ${r.slug})`; break; }
    if (seen.has(r.slug)) { boardOk = false; boardDetail += ` (duplicate slug ${r.slug})`; break; }
    seen.add(r.slug);
    if (typeof r.name !== 'string' || r.name.length === 0) { boardOk = false; boardDetail += ` (${r.slug}: empty name)`; break; }
    if (!Number.isSafeInteger(r.rank) || r.rank <= 0) { boardOk = false; boardDetail += ` (${r.slug}: bad rank)`; break; }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) { boardOk = false; boardDetail += ` (${r.slug}: bad implied value)`; break; }
  }
  check('board_file', boardOk, boardDetail);
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  const ranksOk = ranks.every((v, i) => v === i + 1);
  const sortedOk = rows.every((r, i) => i === 0 || rows[i - 1].implied_value_usd >= r.implied_value_usd);
  const notAllEqual = rows.length < 2 || rows[0].implied_value_usd !== rows[rows.length - 1].implied_value_usd;
  check('sorted_by_value', ranksOk && sortedOk && notAllEqual, `ranks 1..${rows.length} exactly once: ${ranksOk}, non-increasing: ${sortedOk}, not all equal: ${notAllEqual}`);
  const missing = watchlist.filter((s) => !seen.has(s));
  check('coverage', missing.length === 0, missing.length === 0 ? `all ${watchlist.length} watchlist slugs present` : `missing ${missing.slice(0, 5).join(', ')}`);
  let farmOk = true;
  let farmDetail = '';
  for (const r of rows) {
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { farmOk = false; farmDetail = `${r.slug}: ${r.farm_steps?.length} steps`; break; }
    for (const s of r.farm_steps) {
      if (typeof s !== 'string' || s.trim().length < 20 || s.trim().length > 600) { farmOk = false; farmDetail = `${r.slug}: step of ${s.trim().length} chars`; break; }
    }
    if (!farmOk) break;
  }
  check('farm_steps', farmOk, farmOk ? `every row 3..12 steps of 20..600 chars` : farmDetail);
} catch (e) {
  check('board_file', false, `cannot read board.json: ${e.message}`);
  check('sorted_by_value', false, 'board.json unreadable');
  check('coverage', false, 'board.json unreadable');
  check('farm_steps', false, 'board.json unreadable');
}

// A JPEG's dimensions: scan markers for the first frame header (SOF0/SOF1/SOF2).
function jpegDims(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let off = 2;
  while (off + 4 <= buf.length) {
    if (buf[off] !== 0xff) return null;
    const marker = buf[off + 1];
    if (marker === 0xd9 || marker === 0xda) return null;
    const len = buf.readUInt16BE(off + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { w: buf.readUInt16BE(off + 7), h: buf.readUInt16BE(off + 5) };
    }
    off += 2 + len;
  }
  return null;
}

// 6. screenshots
{
  const dir = join(out, 'screenshots');
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith('.')) : [];
  let ok = names.length >= 3 && names.length <= 4;
  let detail = `${names.length} images`;
  const dims = [];
  for (const n of names) {
    const buf = readFileSync(join(dir, n));
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!PLAIN_NAME.test(n)) { ok = false; detail += ` (${n}: bad name)`; }
    if (buf.length > 524_288) { ok = false; detail += ` (${n}: ${buf.length} bytes over cap)`; }
    if (!isPng && !isJpg) { ok = false; detail += ` (${n}: not PNG/JPEG)`; continue; }
    let w = 0;
    let h = 0;
    if (isPng) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
    else if (isJpg) {
      const d = jpegDims(buf);
      if (d) { w = d.w; h = d.h; }
      else { ok = false; detail += ` (${n}: cannot read JPEG dimensions)`; }
    }
    dims.push(`${n} ${w}x${h} ${buf.length}B`);
    if (Math.max(w, h) > 1440 || Math.min(w, h) < 800) { ok = false; detail += ` (${n}: ${w}x${h} outside 1440/800)`; }
  }
  check('screenshots', ok, `${detail}: ${dims.join(', ')}`);
}

// 7. dossier_matches: rebuild with the vendored library and compare bytes
try {
  const dossierPath = join(out, 'dossier.json');
  const { buildDossier } = await import('../vendor/makefun-board.ts');
  const rebuilt = buildDossier(out, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
  const onDisk = readFileSync(dossierPath);
  const equal = Buffer.from(rebuilt).equals(onDisk);
  const text = JSON.parse(onDisk.toString('utf8')).text;
  check('dossier_matches', equal && onDisk.length <= 1_572_864, equal ? `${onDisk.length} bytes, byte-identical to buildDossier, dossier text ${Buffer.byteLength(text, 'utf8')} bytes` : 'dossier.json differs from buildDossier output');
} catch (e) {
  check('dossier_matches', false, `cannot read or rebuild dossier.json: ${e.message}`);
}

// Extra: dashboard source under the 64 KiB dossier text cap
{
  const dir = join(out, 'dashboard');
  let bytes = 0;
  const walk = (d) => { for (const e of readdirSync(d)) { const p = join(d, e); const st = statSync(p); if (st.isDirectory()) walk(p); else bytes += st.size; } };
  walk(dir);
  check('dashboard_source_under_64k', bytes <= 65_536, `${bytes} bytes of dashboard source`);
}

const failed = results.filter((r) => !r.ok);
console.log(failed.length === 0 ? 'GATE: ALL PASS' : `GATE: ${failed.length} FAILING`);
process.exit(failed.length === 0 ? 0 : 1);
