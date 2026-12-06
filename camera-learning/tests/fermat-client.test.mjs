import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupPayload, requestLookup, parseFermatRecords, formatBirthday, requestLookupViaWorker, FermatUpstreamError } from '../src/fermat-client.mjs';

test('Observed phone payload matches Fermat request; fake phone fixture only',()=>{
  const body=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  assert.deepEqual(Object.fromEntries(body),{action:'my_special_ajax_call',name:'',birthday:'',thi:'573',phone:'0000000000',option:'option2'});
});
test('Name mode uses confirmed option1; validation rejects invalid dates and missing consent',()=>{
  const body=lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'29/02/2016',consent:true});
  assert.equal(body.get('option'),'option1');
  assert.equal(body.get('phone'),'');
  assert.throws(()=>lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'31/02/2016',consent:true}));
  assert.throws(()=>lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:false}));
});
const fixture = (round,score,award,id='TEST001',name='Thí Sinh Mẫu',birthday='01/01/2018')=>`<ul class="view-ts text-center clearfix">
<li><span>SBD(ID Exam):</span><strong>${id}</strong></li><li><span>Họ tên:</span><strong>${name}</strong></li><li><span>Ngày sinh:</span><strong>${birthday}</strong></li><li><span>Khối / Cấp độ thi:</span><strong>Khối 3</strong></li>
<li><span>Trường:</span><strong>Trường Mẫu</strong></li><li><span>Địa Điểm / ID Zoom:</span><strong>TEST SECRET</strong></li><li><span>Thời gian thi:</span><strong>14h-16h Ngày 06/12/2026</strong></li>
<li><span>Điểm:</span><strong style="color:red">${score}</strong></li><li><span>Giải:</span><strong style="color:red">${award}</strong></li><li><span>Vòng thi:</span><strong>${round}</strong></li><li><span>Ghi chú / Link thi:</span><strong><a href="https://example.invalid/private.png">TẢI THẺ DỰ THI</a></strong></li></ul>`;
const response=fixture("Vòng Quốc Gia TIMO 2026-2027","CHƯA CÓ KẾT QUẢ","CHƯA CÓ KẾT QUẢ")+fixture("Vòng Loại TIMO 2026-2027","80 / 100","Được vào Vòng quốc gia")+fixture("Vòng Loại TIMO 2026-2027","CHƯA CÓ KẾT QUẢ","CHƯA CÓ KẾT QUẢ");
const named=lookupPayload({exam:'590',mode:'name',name:'Thí Sinh Mẫu',birthday:'01/01/2018',consent:true});
test('Observed UL response: preserve all three rounds, including pending and repeated rounds',()=>{
  const parsed=parseFermatRecords(response,named);
  assert.equal(parsed.status,'ok');assert.equal(parsed.records.length,3);
  assert.deepEqual(parsed.records.map(r=>r.status),['pending','scored','pending']);
  assert.equal(parsed.records[1].fields.find(f=>f.label==='Điểm').value,'80 / 100');
  assert.equal(parsed.records[1].fields.find(f=>f.label==='Giải').value,'Được vào Vòng quốc gia');
  for(const secret of ['TEST001','Thí Sinh Mẫu','01/01/2018','TEST SECRET','private.png','Trường Mẫu']) assert.ok(!JSON.stringify(parsed).includes(secret));
});
test('Multiple identities and mismatched lookup data fail closed',()=>{
  const phone=lookupPayload({exam:'590',mode:'phone',phone:'0000000000',consent:true});
  assert.equal(parseFermatRecords(response+fixture('Vòng Loại','90','Gold','TEST002'),phone).status,'ambiguous');
  assert.equal(parseFermatRecords(fixture('Vòng Loại','90','Gold','TEST001','Tên Khác'),named).status,'ambiguous');
});
test('JSON wrapper supported; unknown or malformed response not presented as a result',()=>{
  assert.equal(parseFermatRecords(JSON.stringify({data:response}),named).records.length,3);
  assert.equal(parseFermatRecords('0',named).status,'unrecognized');
  assert.equal(parseFermatRecords('<html><body>error</body></html>',named).status,'unrecognized');
  assert.equal(parseFermatRecords(fixture('Vòng Loại','<img src=x>','Gold'),named).status,'unrecognized');
});
test('Worker request uses compatible options, no cookies, no redirects and no caching',async()=>{
  const payload=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  let called=false;
  const text=await requestLookup(payload,{fetcher:async(url,options)=>{
    called=true;
    assert.equal(url,'https://olympic.fermat.edu.vn/wp-admin/admin-ajax.php');
    assert.equal(options.method,'POST');
    assert.equal(options.credentials,undefined);assert.equal(options.mode,undefined);
    assert.equal(options.redirect,'manual');assert.equal(options.cache,'no-store');
    assert.equal(options.headers['Content-Type'],'application/x-www-form-urlencoded;charset=UTF-8');
    assert.equal(options.body,payload.toString());
    return new Response('{"score":85}');
  }});
  assert.ok(called);assert.equal(text,'{"score":85}');
});

test('Mobile birthday accepts digits and formats valid dates without a slash key',()=>{
  assert.equal(formatBirthday('1'),'1');
  assert.equal(formatBirthday('190'),'19/0');
  assert.equal(formatBirthday('19012018'),'19/01/2018');
  assert.equal(formatBirthday('19/01/2018'),'19/01/2018');
  assert.equal(lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'29022016',consent:true}).get('birthday'),'29/02/2016');
  assert.throws(()=>lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'31022016',consent:true}));
});
test('Browser submits to same-origin Worker with no credentials; unavailable proxy fails closed',async()=>{
  const payload=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  const parsed=await requestLookupViaWorker(payload,{fetcher:async(url,options)=>{
    assert.equal(url,'/api/exams/fermat/lookup');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(JSON.parse(options.body).consent,true);
    return new Response(JSON.stringify({status:'ok',records:[]}));
  }});
  assert.equal(parsed.status,'ok');
  await assert.rejects(requestLookupViaWorker(payload,{fetcher:async()=>new Response('',{status:503})}),/chưa khả dụng/);
});

test('Worker reports upstream status without exposing body or following redirects',async()=>{
  const payload=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  let requests=0;
  await assert.rejects(requestLookup(payload,{fetcher:async()=>{requests++;return new Response('private',{status:302,headers:{Location:'https://example.invalid/'}})}}),e=>e instanceof FermatUpstreamError&&e.code==='UPSTREAM_REDIRECT'&&e.upstreamStatus===302);
  assert.equal(requests,1);
  await assert.rejects(requestLookup(payload,{fetcher:async()=>new Response('private',{status:403})}),e=>e.code==='UPSTREAM_HTTP'&&e.upstreamStatus===403);
  await assert.rejects(requestLookup(payload,{fetcher:async()=>{throw Error('secret')}}),e=>e.code==='UPSTREAM_NETWORK'&&!e.message.includes('secret'));
  const controller=new AbortController();controller.abort();
  await assert.rejects(requestLookup(payload,{signal:controller.signal,fetcher:async()=>{throw Error('abort')}}),e=>e.code==='UPSTREAM_TIMEOUT');
  await assert.rejects(requestLookup(payload,{fetcher:async()=>new Response('x'.repeat(128001))}),e=>e.code==='UPSTREAM_TOO_LARGE');
  await assert.rejects(requestLookupViaWorker(payload,{fetcher:async()=>new Response(JSON.stringify({code:'UPSTREAM_HTTP',upstreamStatus:403}),{status:502})}),/HTTP \(403\)/);
});
