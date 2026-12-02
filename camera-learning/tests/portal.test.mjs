import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://hoc.linhsumi.io.vn';
const pages = ['/', '/gioi-thieu/', '/huong-dan/', '/lien-he/', '/bao-mat/'];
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
