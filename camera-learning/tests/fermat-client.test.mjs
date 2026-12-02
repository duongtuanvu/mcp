import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupPayload, requestLookup, resultFields } from '../src/fermat-client.mjs';

test('Observed phone payload matches Fermat request; fake phone fixture only',()=>{
  const body=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  assert.deepEqual(Object.fromEntries(body),{action:'my_special_ajax_call',name:'',birthday:'',thi:'573',phone:'0000000000',option:'option2'});
});
test('Name mode uses inferred option1; validation rejects invalid dates and missing consent',()=>{
  const body=lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'29/02/2016',consent:true});
  assert.equal(body.get('option'),'option1');
  assert.equal(body.get('phone'),'');
  assert.throws(()=>lookupPayload({exam:'573',mode:'name',name:'Thí Sinh Mẫu',birthday:'31/02/2016',consent:true}));
  assert.throws(()=>lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:false}));
});
test('Only explicitly recognized result values; raw HTML, credentials, multiple records never rendered',()=>{
  const parse=()=>[];
  assert.deepEqual(resultFields(JSON.stringify({data:{score:85,award:'Gold',password:'secret',phone:'0000000000'}}),parse),[{label:'Điểm',value:'85'},{label:'Giải thưởng',value:'Gold'}]);
  assert.deepEqual(resultFields(JSON.stringify({data:[{score:1},{score:2}]}),parse),[]);
  assert.deepEqual(resultFields('0',parse),[]);
  assert.deepEqual(resultFields('<table></table>',()=>[['Điểm','95'],['Điểm','85']]),[]);
  assert.deepEqual(resultFields('<table></table>',()=>[['Điểm','<img src=x>'],['Mật khẩu','12345']]),[]);
});
test('Request is direct, no cookies, no redirects, no caching or referral; no network used',async()=>{
  const payload=lookupPayload({exam:'573',mode:'phone',phone:'0000000000',consent:true});
  let called=false;
  const text=await requestLookup(payload,{fetcher:async(url,options)=>{
    called=true;
    assert.equal(url,'https://olympic.fermat.edu.vn/wp-admin/admin-ajax.php');
    assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');assert.equal(options.mode,'cors');
    assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.body,payload);
    return new Response('{"score":85}');
  }});
  assert.ok(called);assert.equal(text,'{"score":85}');
});
