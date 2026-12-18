import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyPortalShell } from '../scripts/portal-shell.mjs';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://hoc.linhsumi.io.vn';
const examData = JSON.parse(await read('data/exams.json'));
const pages = ['/', '/gioi-thieu/', '/huong-dan/', '/lien-he/', '/bao-mat/', '/tra-cuu-diem-thi/', '/lich-thi/', '/kho-bai-tap/', '/tao-de-thi/', '/danh-gia-nang-luc/', '/lop-hoc/', '/goi-hoc/', ...[1,2,3,4,5].map(g=>'/kho-bai-tap/lop-'+g+'/'), ...examData.exams.map(e=>'/tra-cuu-diem-thi/'+e.id+'/')];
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
test('Shared public footer exposes phone and Zalo contact on every public page', async () => {
  for (const path of pages) {
    const html = await read(path.slice(1) + 'index.html');
    const transformed = applyPortalShell(html, path);
    const footer = transformed.match(/<footer class="portal-footer">[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer, 'Footer missing on ' + path);
    assert.match(footer, /Dương Tuấn Vũ/);
    assert.match(footer, /href="tel:\+84936831312"/);
    assert.match(footer, /href="https:\/\/zalo\.me\/0936831312"/);
    assert.match(footer, /aria-label="Liên hệ Dương Tuấn Vũ qua Zalo"/);
    assert.match(footer, /class="footer-contact-row"/);
    assert.doesNotMatch(footer, /<span>Zalo<\/span>|footer-contact-heading|footer-contact-label/);
    assert.equal((footer.match(/class="footer-contact"/g) || []).length, 1);
    assert.equal((footer.match(/class="footer-contact-row"/g) || []).length, 1);
    const footerNav = footer.match(/<nav aria-label="Điều hướng cuối trang">[\s\S]*?<\/nav>/)?.[0];
    assert.ok(footerNav, 'Footer navigation missing on ' + path);
    assert.ok(footerNav.includes('href="/bao-mat/">Quyền riêng tư</a>'));
    assert.equal((footerNav.match(/<a href=/g) || []).length, 4);
  }
  const game = await read('choi/index.html');
  assert.equal(applyPortalShell(game, '/choi/'), game);
});
test('Footer navigation keeps all four links on one unwrapped row', async () => {
  const css = await read('src/portal-layout.css');
  assert.ok(css.includes('.portal-footer nav{display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center;justify-content:flex-end;gap:8px 14px;max-width:none;width:max-content;white-space:nowrap}'));
  const desktopRule = '.portal-footer nav{display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center;justify-content:flex-end;gap:8px 14px;max-width:none;width:max-content;white-space:nowrap}';
  const mobileRule = '@media(max-width:600px){.portal-footer nav{gap:4px 10px;font-size:13px;flex-wrap:nowrap;white-space:nowrap}}';
  assert.ok(css.lastIndexOf(mobileRule) > css.lastIndexOf(desktopRule), 'Mobile no-wrap rule must override the desktop rule');
  assert.ok(css.includes('@media(max-width:360px){.portal-footer nav{gap:4px 8px;font-size:12px}}'));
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

test('Exam catalog has unique slugs, sourced events and only approved Fermat lookup forms', async () => {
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
    const supported = ['timo', 'hkimo'].includes(e.id);
    if (!supported && e.id !== 'ioe') assert.ok(html.includes(`href="${e.lookup}"`), e.id + ': missing official lookup link');
    assert.ok(html.includes('rel="noopener noreferrer"'));
    assert.equal(html.includes('<form'), supported || e.id === 'ioe', e.id + ': unexpected form');
    const apiPaths = [...html.matchAll(/\/api\/[^\s"'<>]*/g)].map(match => match[0]);
    assert.deepEqual(apiPaths, supported ? ['/api/exams/fermat/lookup'] : [], e.id + ': unexpected API endpoint');
  }
});


test('TIMO and HKIMO open with the native form; external-only pages keep their organizer link', async () => {
  for (const e of examData.exams) {
    const html=await read('tra-cuu-diem-thi/'+e.id+'/index.html');
    const supported=['timo','hkimo'].includes(e.id);
    assert.equal(html.includes('data-fermat-form'),supported);
    assert.ok(!html.includes('<iframe'));
    if(supported) {
      assert.match(html, /data-fermat-panel data-fermat-inline aria-labelledby/);
      assert.doesNotMatch(html, /data-fermat-open|data-fermat-close|Thông tin kỳ thi|tra cứu trực tiếp trên Fermat/i);
      const schedule = html.indexOf(`<h2>Lịch thi ${e.name}</h2>`);
      assert.ok(schedule > html.indexOf('data-fermat-form'), e.id + ': show form before schedule');
      assert.match(html,/id="fermat-consent"/);
      assert.match(html,/action="\/api\/exams\/fermat\/lookup"/);
      assert.match(html,/id="fermat-birth" type="text" inputmode="numeric"/);
      assert.match(html,/dấu \/ tự động xuất hiện/);
    } else {
      assert.doesNotMatch(html,/data-fermat-panel|data-fermat-open|data-fermat-close/);
    }
  }
  const js=await read('src/portal.js');
  assert.match(js,/\/api\/exams\/fermat\/catalog/);
  assert.ok(!js.includes('frame.contentDocument'));
});

test('IOE offers two public ranking destinations without collecting personal details', async () => {
  const route = '/tra-cuu-diem-thi/ioe/';
  const html = await read(route.slice(1) + 'index.html');
  const picker = html.match(/<form data-ioe-form[^>]*>[\s\S]*?<\/form>/)?.[0];
  assert.ok(picker, 'picker visible in first HTML response');
  assert.match(picker, /action="https:\/\/ioe\.vn\/tong-hop\/bang-xep-hang\/thi-chinh-thuc" method="get"/);
  assert.match(picker, /formaction="https:\/\/ioe\.vn\/tong-hop\/bang-xep-hang\/vinh-danh"/);
  assert.deepEqual([...picker.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(m=>m[1]), ['Điểm vòng thi','Vinh danh']);
  assert.doesNotMatch(picker, /<input|<textarea|name=|hidden|disabled/);
  assert.doesNotMatch(html, /data-fermat-|\/api\/exams|<iframe/);
  assert.match(html, /bảng xếp hạng vòng thi chính thức/);
  assert.match(html, /tài khoản học sinh trên IOE/);
  assert.ok(html.indexOf(picker) < html.indexOf('Lịch thi IOE'));
  assert.ok((await read('tra-cuu-diem-thi/index.html')).includes('href="'+route+'"'));
  assert.ok((await read('public/sitemap.xml')).includes('<loc>'+origin+route+'</loc>'));
});
