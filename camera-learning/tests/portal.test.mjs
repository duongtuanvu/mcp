import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://hoc.linhsumi.io.vn';
const examData = JSON.parse(await read('data/exams.json'));
const pages = ['/', '/gioi-thieu/', '/huong-dan/', '/lien-he/', '/bao-mat/', '/tra-cuu-diem-thi/', '/lich-thi/', ...examData.exams.map(e=>'/tra-cuu-diem-thi/'+e.id+'/')];
test('Public pages contain crawlable content, canonical URL, navigation and no game entry', async () => {
  const sitemap = await read('public/sitemap.xml');
  for (const path of pages) {
    const html = await read(path.slice(1) + 'index.html');
    assert.match(html, /<html lang="vi">/);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
    assert.ok(html.includes('href="/choi/"'));
    assert.ok(html.includes('name="description"'));
    assert.ok(html.includes('property="og:title"'));
    assert.ok(!html.includes('/src/main.tsx'));
    assert.ok(sitemap.includes('<loc>' + origin + path + '</loc>'));
    for (const [,href] of html.matchAll(/href="(\/[^"]*)"/g)) {
      if (href.endsWith('/')) assert.ok([...pages, '/choi/'].includes(href), href);
    }
  }
  assert.ok(!sitemap.includes('/choi/'));
});
test('Game entry and PWA still load game; missing URLs are not SPA soft 404', async () => {
  const game = await read('choi/index.html');
  assert.match(game, /src="\/src\/main.tsx"/);
  assert.match(game, /noindex, follow/);
  const manifest = JSON.parse(await read('public/manifest.webmanifest'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/choi/');
  assert.match(await read('wrangler.jsonc'), /"not_found_handling": "404-page"/);
  const sw = await read('public/sw.js');
  assert.match(sw, /cache\.put\(request, response\.clone\(\)\)/);
  assert.ok(!sw.includes("cache.put('/',"));
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
});

test('Exam catalog has unique slugs and dated sourced events; never asks for student information', async () => {
  const ids = new Set();
  for (const e of examData.exams) {
    assert.match(e.id, /^[a-z0-9-]+$/); assert.ok(!ids.has(e.id)); ids.add(e.id);
    assert.ok(['direct','portal','account'].includes(e.kind));
    for (const link of [e.source,e.lookup,...e.events.map(event=>event.source)]) assert.equal(new URL(link).protocol,'https:');
    for (const event of e.events) {
      assert.match(event.start,/^\d{4}-\d{2}-\d{2}$/);
      assert.equal(new Date(event.start+'T00:00:00Z').toISOString().slice(0,10),event.start);
      if (event.end) assert.ok(event.end>=event.start);
      assert.ok(['announced','tentative'].includes(event.status));
    }
    const html = await read('tra-cuu-diem-thi/'+e.id+'/index.html');
    assert.ok(html.includes(e.lookup)); assert.ok(html.includes('rel="noopener noreferrer"'));
    assert.ok(!html.includes('<form')); assert.ok(!html.includes('/api/'));
  }
});

test('Fermat lookup offers two explicit paths, with no iframe until opt-in and no native student form', async () => {
  for (const e of examData.exams) {
    const html = await read('tra-cuu-diem-thi/'+e.id+'/index.html');
    const supported = ['timo','hkimo'].includes(e.id);
    assert.equal(html.includes('data-fermat-open'), supported);
    assert.equal(html.includes('data-fermat-panel hidden'), supported);
    assert.ok(!html.includes('<iframe'));
    if (supported) {
      assert.match(html,/Tra cứu trên Monster Math/);
      assert.match(html,/Tra cứu trực tiếp trên Fermat/);
      assert.ok(html.includes('href="https://olympic.fermat.edu.vn/"'));
    }
  }
  const js=await read('src/portal.js');
  assert.match(js,/frame\.src = 'https:\/\/olympic\.fermat\.edu\.vn\/'/);
  assert.match(js,/host\.replaceChildren\(\)/);
  assert.ok(!js.includes('frame.contentDocument'));
  assert.ok(!js.includes('frame.contentWindow'));
});
