import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {disabledAds,normalizeAds,pageForAds,slotsForPage,canRequestAds,AD_MAX_SLOTS} from '../src/ads/config.mjs';
const ready={enabled:true,publisherId:'ca-pub-1234567890123456',slotTop:'1234567890',slotBottom:'0987654321',pages:['home','library','exams','calendar','info'],privacyReady:true};
test('manual ads strict configuration and two-slot maximum',()=>{
 assert.deepEqual(normalizeAds(disabledAds()),disabledAds());assert.equal(slotsForPage(normalizeAds(ready),'/').length,AD_MAX_SLOTS);assert.equal(slotsForPage({...ready,slotBottom:''},'/').length,1);
 for(const c of [{...ready,privacyReady:false},{...ready,publisherId:'<script>'},{...ready,slotBottom:ready.slotTop},{...ready,slotTop:'abc'},{...ready,pages:['game']},{...ready,pages:['home','home']},{...ready,script:'https://example.com'},{...ready,enabled:'true'}])assert.throws(()=>normalizeAds(c),/MM_ADS_/);
 assert.equal(slotsForPage({...ready,enabled:false},'/').length,0);
});
test('allowlist excludes gameplay, private forms and other regions',()=>{
 for(const p of ['/','/kho-bai-tap/','/kho-bai-tap/lop-3/','/tra-cuu-diem-thi/','/lich-thi/','/gioi-thieu/'])assert.ok(pageForAds(p));
 for(const p of ['/choi/','/admin/','/tao-de-thi/','/danh-gia-nang-luc/','/tra-cuu-diem-thi/timo/','/tra-cuu-diem-thi/hkimo/','/lien-he/','/lop-hoc/','/bao-mat/','/file.pdf','/kho-bai-tap/lop-6/'])assert.equal(slotsForPage(ready,p).length,0,p);
 const c={country:'VN',hasSession:false,origin:'https://hoc.linhsumi.io.vn'};assert.equal(canRequestAds(c),true);
 for(const d of [{country:'GB'},{country:undefined},{hasSession:true},{origin:'https://preview.example.test'}])assert.equal(canRequestAds({...c,...d}),false);
});
test('portal ad code requires child treatment and does not enter game bundle',async()=>{
 const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');const ads=await read('src/ads/portal-ads.js');
 assert.match(ads,/requestNonPersonalizedAds=1/);assert.match(ads,/data-tag-for-age-treatment','1'/);assert.match(ads,/localStorage.length===0/);assert.match(ads,/Phụ huynh đồng ý/);
 assert.ok(!(await read('src/main.tsx')).includes('portal-ads'));assert.ok(!(await read('choi/index.html')).includes('adsbygoogle'));
});
