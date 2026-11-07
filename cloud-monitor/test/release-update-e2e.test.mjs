import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash, generateKeyPairSync } from 'node:crypto';
import { routeReleaseRequest } from '../src/release-api.mjs';
import worker from '../src/worker.mjs';
import { crc32 } from '../../extensions/ai-runner-v4/lib/update-archive.mjs';
import { signReleaseManifest } from '../../extensions/ai-runner-v4/lib/release-sign-node.mjs';
import { verifyReleaseSignature } from '../../extensions/ai-runner-v4/lib/release-protocol.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { UpdateAgent } from '../../extensions/ai-runner-v4/client/update-agent.mjs';
import { sha } from '../src/monitor-security.mjs';
import { deviceIdentity } from './live-fixture.mjs';
import { installFixture } from '../../extensions/ai-runner-v4/tests/phase7-fixtures.mjs';

function storedZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    data.copy(local, 30 + name.length);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const origin = 'https://monitor.linhsumi.io.vn';
const adminKey = 'release-admin-secret-key-thirty-two-characters-min';
const signingPem = fs.readFileSync(new URL('./fixtures/release-signing-key.pem', import.meta.url), 'utf8');

class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const f of [
      'schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql',
      'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql',
      'migration-oneclick.sql', 'migration-ai-jobs.sql', 'migration-chat-history.sql', 'migration-release-health.sql', 'migration-manual-ota.sql',
    ]) {
      this.sqlite.exec(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
    }
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
  }
  prepare(query) {
    const st = this.sqlite.prepare(query);
    return {
      bind: (...args) => ({
        first: async () => st.get(...args) ?? null,
        all: async () => ({ results: st.all(...args) }),
        run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
      }),
    };
  }
}

function monitorFetch(env, url, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('origin', origin);
  return worker.fetch(new Request(url, { ...init, headers }), env);
}

test('release signature verify rejects tampering', async () => {
  const base = {
    releaseId: randomUUID(),
    version: '4.0.1',
    channel: 'staging',
    platform: 'win32',
    architecture: 'x64',
    publishedAt: Math.floor(Date.now() / 1000),
    minimumSupportedVersion: '4.0.0',
    artifactUrl: 'https://example.invalid/a.zip',
    artifactSize: 128,
    sha256: 'a'.repeat(64),
    signingKeyId: 'linsumi-staging-test-ed25519',
    rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [] },
    updateType: 'patch',
    healthChecks: ['version_file'],
    rollbackPolicy: { automatic: true },
  };
  const signed = signReleaseManifest(base, signingPem);
  const pub = { kty: 'OKP', crv: 'Ed25519', x: 'XYje2aZt7rznabwMjwHvKh1N0DYo0pbMkn8ZIE4X1NQ' };
  assert.equal((await verifyReleaseSignature(signed, pub)).ok, true);
  assert.equal((await verifyReleaseSignature({ ...signed, sha256: 'b'.repeat(64) }, pub)).ok, false);
});

test('admin publish and signed device update check', async () => {
  const db = new LocalD1();
  const env = { DB: db, PROVISION_DB: db, MONITOR_RELEASE_ADMIN_KEY: adminKey };
  const manifest = signReleaseManifest({
    releaseId: randomUUID(),
    version: '4.0.1',
    channel: 'staging',
    platform: 'win32',
    architecture: 'x64',
    publishedAt: Math.floor(Date.now() / 1000),
    minimumSupportedVersion: '4.0.0',
    artifactUrl: 'http://127.0.0.1/a.zip',
    artifactSize: 10,
    sha256: 'a'.repeat(64),
    signingKeyId: 'linsumi-staging-test-ed25519',
    rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [] },
    updateType: 'patch',
    healthChecks: ['version_file'],
    rollbackPolicy: { automatic: true },
  }, signingPem);

  const pub = await monitorFetch(env, origin + '/api/admin/releases/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-monitor-release-admin-key': adminKey },
    body: JSON.stringify({ manifest }),
  });
  assert.equal(pub.status, 201);

  const userId = randomUUID();
  db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
    .run(userId, 'upduser', 'aa', 'bb', 210_000, 1, 1);
  const pc = deviceIdentity(env);
  db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(randomUUID(), userId, 'Upd PC', pc.deviceId, JSON.stringify(pc.publicKey), await sha(pc.publicKey.x + '.' + pc.publicKey.y), 1, 1);

  const transport = new CloudJobTransport({
    monitorBaseUrl: origin,
    identity: { deviceId: pc.deviceId, privateKeyPem: pc.privateKeyPem },
    fetchFn: (url, init) => monitorFetch(env, url, init),
  });
  const probe = await transport.updateCheck({ channel: 'staging', currentVersion: '4.0.0' });
  assert.equal(probe.updateAvailable, false, 'Unattended clients receive no update without consent');
  const pcRow = db.sqlite.prepare('SELECT id FROM monitor_devices WHERE provision_device_id=?').get(pc.deviceId);
  db.sqlite.prepare("INSERT INTO pc_manual_update_requests(device_id,release_id,current_version,target_version,status,requested_by,requested_at,expires_at,updated_at) VALUES(?,?,?,?,'approved',?,?,?,?)")
    .run(pcRow.id,manifest.releaseId,'4.0.0','4.0.1',userId,1,Math.floor(Date.now()/1000)+900,1);
  const check = await transport.updateCheck({ channel: 'staging', currentVersion: '4.0.0' });
  assert.equal(check.updateAvailable, true);
  assert.equal(check.manifest.version, '4.0.1');

  const bad = { ...manifest, signature: 'A'.repeat(86) };
  const tamper = await monitorFetch(env, origin + '/api/admin/releases/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-monitor-release-admin-key': adminKey },
    body: JSON.stringify({ manifest: bad }),
  });
  assert.equal(tamper.status, 400);
});

test('local patch apply and rollback with an explicit unit-test Doctor fixture', { skip: process.platform !== 'win32' ? 'Windows PowerShell required' : false }, async (t) => {
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '../..');
  const tmpInstall = await installFixture();
  const stateDir = path.join(tmpInstall, 'state');
  await fsp.mkdir(path.join(tmpInstall, 'extensions', 'hybrid'), { recursive: true });
  await fsp.mkdir(path.join(tmpInstall, 'extensions', 'ai-runner-v4', 'runtime'), { recursive: true });
  await fsp.cp(path.join(repoRoot, 'extensions/hybrid/update-helper.mjs'), path.join(tmpInstall, 'extensions', 'hybrid', 'update-helper.mjs'));
  await fsp.cp(path.join(repoRoot, 'extensions/ai-runner-v4/runtime/trusted-release-keys.json'), path.join(tmpInstall, 'extensions', 'ai-runner-v4', 'runtime', 'trusted-release-keys.json'));
  await fsp.mkdir(path.join(tmpInstall, 'runtime'), { recursive: true });
  await fsp.writeFile(path.join(tmpInstall, 'runtime', 'linsumi-version.json'), JSON.stringify({ version: '4.0.0', releaseId: null }));

  const releaseId = randomUUID();
  const patchDir = path.join(tmpInstall, 'patch-build');
  await fsp.mkdir(path.join(patchDir, 'runtime'), { recursive: true });
  await fsp.writeFile(path.join(patchDir, 'patch-manifest.json'), JSON.stringify({ version: '4.0.1', releaseId, files: ['runtime/linsumi-version.json'] }));
  await fsp.writeFile(path.join(patchDir, 'runtime', 'linsumi-version.json'), JSON.stringify({ version: '4.0.1', releaseId }));
  const zipBuf = storedZip([
    { name: 'patch-manifest.json', data: await fsp.readFile(path.join(patchDir, 'patch-manifest.json')) },
    { name: 'runtime/linsumi-version.json', data: await fsp.readFile(path.join(patchDir, 'runtime', 'linsumi-version.json')) },
  ]);
  const sha256 = createHash('sha256').update(zipBuf).digest('hex');

  const server = http.createServer((_req, res) => { res.writeHead(200); res.end(zipBuf); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const artifactUrl = `http://127.0.0.1:${server.address().port}/patch.zip`;

  const manifest = signReleaseManifest({
    releaseId,
    version: '4.0.1',
    channel: 'staging',
    platform: 'win32',
    architecture: 'x64',
    publishedAt: Math.floor(Date.now() / 1000),
    minimumSupportedVersion: '4.0.0',
    artifactUrl,
    artifactSize: zipBuf.length,
    sha256,
    signingKeyId: 'linsumi-staging-test-ed25519',
    rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [] },
    updateType: 'patch',
    healthChecks: ['version_file'],
    rollbackPolicy: { automatic: true },
  }, signingPem);

  const agent = new UpdateAgent({ installRoot: tmpInstall, stateDir, channel: 'staging' });
  await agent.maybeApplyFromCheck(null, { updateAvailable: true, manifest });
  let version = JSON.parse(await fsp.readFile(path.join(tmpInstall, 'runtime', 'linsumi-version.json'), 'utf8'));
  assert.equal(version.version, '4.0.1');

  const state = await agent.loadState();
  await agent.rollback(state, 'SIMULATED_FAILURE');
  version = JSON.parse(await fsp.readFile(path.join(tmpInstall, 'runtime', 'linsumi-version.json'), 'utf8'));
  assert.equal(version.version, '4.0.0');
});


test('Cloud selects only a signed delta for the requesting installed base version', async () => {
  const db = new LocalD1();
  const env = { DB: db, PROVISION_DB: db, MONITOR_RELEASE_ADMIN_KEY: adminKey };
  const userId = randomUUID();
  db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
    .run(userId, 'delta-user', 'aa', 'bb', 210_000, 1, 1);
  const pc = deviceIdentity(env);
  db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(randomUUID(), userId, 'Delta Test PC', pc.deviceId, JSON.stringify(pc.publicKey), await sha(pc.publicKey.x + '.' + pc.publicKey.y), 1, 1);
  const signed = baseVersion => signReleaseManifest({
    releaseId: randomUUID(), version: '4.0.22', channel: 'staging',
    platform: 'win32', architecture: 'x64', publishedAt: Math.floor(Date.now()/1000),
    minimumSupportedVersion: '4.0.0',
    artifactUrl: 'http://127.0.0.1/delta-'+baseVersion+'.zip',
    artifactSize: 123, sha256: 'a'.repeat(64),
    signingKeyId: 'linsumi-staging-test-ed25519',
    rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [], baseVersion },
    updateType: 'patch', healthChecks: ['doctor'], rollbackPolicy: { automatic: true },
  }, signingPem);
  for (const baseVersion of ['4.0.20','4.0.21']) {
    const manifest = signed(baseVersion);
    const res = await monitorFetch(env, origin + '/api/admin/releases/publish', {
      method: 'POST', headers: {'content-type':'application/json','x-monitor-release-admin-key':adminKey},
      body: JSON.stringify({manifest}),
    });
    assert.equal(res.status,201,await res.text());
  }
  const transport = new CloudJobTransport({
    monitorBaseUrl: origin,
    identity: {deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem},
    fetchFn:(url,init)=>monitorFetch(env,url,init),
  });
  const ownerPc=db.sqlite.prepare('SELECT id FROM monitor_devices WHERE provision_device_id=?').get(pc.deviceId);
  for (const currentVersion of ['4.0.20','4.0.21']) {
    const probe=await transport.updateCheck({channel:'staging',currentVersion});
    assert.equal(probe.updateAvailable,false);
    const releases=db.sqlite.prepare('SELECT id,manifest_json FROM linsumi_releases').all();
    const selected=releases.find(r=>JSON.parse(r.manifest_json).rolloutPolicy.baseVersion===currentVersion);
    db.sqlite.prepare("INSERT INTO pc_manual_update_requests(device_id,release_id,current_version,target_version,status,requested_by,requested_at,expires_at,updated_at) VALUES(?,?,?,?,'approved',?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET release_id=excluded.release_id,current_version=excluded.current_version,target_version=excluded.target_version,status='approved',expires_at=excluded.expires_at")
      .run(ownerPc.id,selected.id,currentVersion,'4.0.22',userId,1,Math.floor(Date.now()/1000)+900,1);
    const check = await transport.updateCheck({ channel: 'staging', currentVersion });
    assert.equal(check.updateAvailable,true);
    assert.equal(check.manifest.version,'4.0.22');
    assert.equal(check.manifest.rolloutPolicy.baseVersion,currentVersion);
    db.sqlite.prepare("UPDATE pc_manual_update_requests SET status='completed' WHERE device_id=?").run(ownerPc.id);
  }
  const upToDate = await transport.updateCheck({channel:'staging',currentVersion:'4.0.22'});
  assert.equal(upToDate.updateAvailable,false);
  const unsupported = await transport.updateCheck({channel:'staging',currentVersion:'4.0.19'});
  assert.equal(unsupported.updateAvailable,false);
});


test('Manual OTA: owner approval, atomic job gate, legacy client and restarted Core',async()=>{
 const db=new LocalD1(),t=Math.floor(Date.now()/1000);
 const keys=generateKeyPairSync('ed25519');
 const privateKey=keys.privateKey.export({format:'pem',type:'pkcs8'});
 const publicKey=keys.publicKey.export({format:'jwk'});
 const env={DB:db,PROVISION_DB:db,MONITOR_RELEASE_ADMIN_KEY:adminKey,
  RELEASE_TRUSTED_PUBLIC_JWKS:JSON.stringify({keys:[{id:'linsumi-prod-fixture',channels:['stable'],publicJwk:publicKey}]})};
 const userId=randomUUID();
 db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
  .run(userId,'manualowner','aa','bb',210000,1,1);
 const pc=deviceIdentity(env),deviceId=randomUUID();
 db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(deviceId,userId,'Manual PC',pc.deviceId,JSON.stringify(pc.publicKey),await sha(pc.publicKey.x+'.'+pc.publicKey.y),1,1);
 db.sqlite.prepare('INSERT INTO pc_health_reports(id,device_id,owner_user_id,schema_version,reported_at,payload_json,current_version,update_status,doctor_ok,online) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(randomUUID(),deviceId,userId,1,t,'{}','4.0.20','idle',null,1);
 const manifest=signReleaseManifest({
  releaseId:randomUUID(),version:'4.0.22',channel:'stable',platform:'win32',architecture:'x64',
  publishedAt:t,minimumSupportedVersion:'4.0.0',
  artifactUrl:'https://ai.linhsumi.io.vn/updates/'+randomUUID()+'.zip',
  artifactSize:1024,sha256:'b'.repeat(64),signingKeyId:'linsumi-prod-fixture',
  rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[],baseVersion:'4.0.20'},
  updateType:'patch',packVersion:'1.0.0',healthChecks:['doctor'],rollbackPolicy:{automatic:true},
 },privateKey);
 const publish=await monitorFetch(env,origin+'/api/admin/releases/publish',{
  method:'POST',headers:{'content-type':'application/json','x-monitor-release-admin-key':adminKey},
  body:JSON.stringify({manifest})});
 assert.equal(publish.status,201,await publish.text());
 const client=new CloudJobTransport({monitorBaseUrl:origin,
  identity:{deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem},
  fetchFn:(url,init)=>monitorFetch(env,url,init)});
 const owner={id:userId,role:'member'};
 const route=async(method,body=null)=>routeReleaseRequest({
  request:new Request(origin+'/api/devices/'+deviceId+'/update',{
   method,...(method==='POST'?{headers:{'content-type':'application/json'},body:JSON.stringify(body||{})}:{})
  }),
  env,path:'/api/devices/'+deviceId+'/update',getSession:async()=>owner,
  json:(x,status=200)=>new Response(JSON.stringify(x),{status}),now:()=>t
 });
 let result=await client.updateCheck({channel:'stable',currentVersion:'4.0.20',currentPackVersion:'1.0.0'});
 assert.equal(result.updateAvailable,false);
 const view=await route('GET');assert.equal(view.status,200);
 const detail=await view.json();
 assert.equal(detail.targetVersion,'4.0.22');
 assert.equal(detail.updateAvailable,true);
 assert.equal(detail.online,true);
 // The same database serializes owner consent with every new job admission.
 const insertJob=id=>db.sqlite.prepare(
  'INSERT INTO ai_jobs(id,owner_user_id,device_id,provision_device_id,status,prompt,created_at) VALUES(?,?,?,?,?,?,?)'
 ).run(id,userId,deviceId,pc.deviceId,'queued','test',t);
 const busyId=randomUUID();insertJob(busyId);
 assert.equal((await route('POST',{releaseId:manifest.releaseId})).status,409);
 db.sqlite.prepare("UPDATE ai_jobs SET status='completed',finished_at=? WHERE id=?").run(t,busyId);
 assert.equal((await route('POST')).status,400,'Approval requires an exact release ID');
 assert.equal((await route('POST',{releaseId:randomUUID()})).status,409,'A stale UI cannot approve a different version');
 const approval=await route('POST',{releaseId:manifest.releaseId});
 assert.equal(approval.status,200,await approval.text());
 assert.throws(()=>insertJob(randomUUID()),/PC_UPDATE_IN_PROGRESS/);
 // Newer eligible release is published while 4.0.22 was already approved.
 const {signature:oldSignature,...baseManifest}=manifest;
 const newer=signReleaseManifest({...baseManifest,releaseId:randomUUID(),version:'4.0.23',
  artifactUrl:'https://ai.linhsumi.io.vn/updates/'+randomUUID()+'.zip',artifactSize:2048},privateKey);
 const newerPublish=await monitorFetch(env,origin+'/api/admin/releases/publish',{
  method:'POST',headers:{'content-type':'application/json','x-monitor-release-admin-key':adminKey},
  body:JSON.stringify({manifest:newer})
 });
 assert.equal(newerPublish.status,201,await newerPublish.text());
 const pinned=await (await route('GET')).json();
 assert.equal(pinned.latestVersion,'4.0.23');
 assert.equal(pinned.latestReleaseId,newer.releaseId);
 assert.equal(pinned.requestVersion,'4.0.22');
 assert.equal(pinned.requestReleaseId,manifest.releaseId);
 result=await client.updateCheck({channel:'stable',currentVersion:'4.0.20',currentPackVersion:'1.0.0'});
 assert.equal(result.updateAvailable,true);
 assert.equal(result.manifest.releaseId,manifest.releaseId);
 const acknowledged=await (await route('GET')).json();
 assert.equal(acknowledged.manualStatus,'installing');
 assert.equal(acknowledged.progress.stage,'awaiting_report');
 assert.equal(acknowledged.progress.downloadTotalBytes,1024,'Progress uses the approved artifact size');
 assert.equal((await route('POST',{releaseId:newer.releaseId})).status,409);
 // Only measured state from this approved release is exposed to the owner.
 db.sqlite.prepare(
  "INSERT INTO pc_update_state(device_id,provision_device_id,update_status,current_version,target_version,last_error_code,state_json,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET update_status=excluded.update_status,current_version=excluded.current_version,target_version=excluded.target_version,state_json=excluded.state_json,updated_at=excluded.updated_at"
 ).run(deviceId,pc.deviceId,'downloading','4.0.20','4.0.22',null,
  JSON.stringify({phase:'downloading',downloadBytes:512,releaseId:manifest.releaseId}),t);
 const downloading=await (await route('GET')).json();
 assert.equal(downloading.progress.stage,'downloading');
 assert.equal(downloading.progress.downloadBytes,512);
 assert.equal(downloading.progress.downloadTotalBytes,1024);
 assert.equal(downloading.progress.errorCode,null);
 const recheck=await client.updateCheck({channel:'stable',currentVersion:'4.0.20',currentPackVersion:'1.0.0'});
 assert.equal(recheck.manifest.releaseId,manifest.releaseId);
 const preserved=await (await route('GET')).json();
 assert.equal(preserved.progress.stage,'downloading','Version check preserves actual Core progress');
 assert.equal(preserved.progress.downloadBytes,512);
 const confirmed=await client.updateOutcome({releaseId:manifest.releaseId,status:'completed',
  currentVersion:'4.0.22',lastErrorCode:null});
 assert.equal(confirmed.ok,true);
 const reconciled=await (await route('GET')).json();
 assert.equal(reconciled.currentVersion,'4.0.22','Signed Core outcome updates installed version');
 assert.equal(reconciled.manualStatus,'completed');
 assert.equal((await client.updateOutcome({releaseId:manifest.releaseId,status:'completed',
  currentVersion:'4.0.22',lastErrorCode:null})).alreadyReported,true);
 const afterRestart=await client.updateCheck({channel:'stable',currentVersion:'4.0.22',currentPackVersion:'1.0.0'});
 assert.equal(afterRestart.updateAvailable,false);
 const final=db.sqlite.prepare('SELECT status FROM pc_manual_update_requests WHERE device_id=?').get(deviceId);
 assert.equal(final.status,'completed');
 const freeJobId=randomUUID();
 assert.doesNotThrow(()=>insertJob(freeJobId));
 db.sqlite.prepare("UPDATE ai_jobs SET status='completed',finished_at=? WHERE id=?").run(t,freeJobId);
 // Once a patch matching the installed base appears, a fresh manual request
 // can start without resurrecting the completed prior release.
 const next=signReleaseManifest({...baseManifest,releaseId:randomUUID(),version:'4.0.23',
  artifactUrl:'https://ai.linhsumi.io.vn/updates/'+randomUUID()+'.zip',
  artifactSize:3072,rolloutPolicy:{...baseManifest.rolloutPolicy,baseVersion:'4.0.22'}},privateKey);
 const nextPublish=await monitorFetch(env,origin+'/api/admin/releases/publish',{
  method:'POST',headers:{'content-type':'application/json','x-monitor-release-admin-key':adminKey},
  body:JSON.stringify({manifest:next})
 });
 assert.equal(nextPublish.status,201,await nextPublish.text());
 const followOn=await (await route('GET')).json();
 assert.equal(followOn.latestVersion,'4.0.23');
 assert.equal(followOn.latestReleaseId,next.releaseId);
 assert.equal(followOn.requestVersion,'4.0.22');
 assert.equal(followOn.manualStatus,'completed');
 assert.equal((await route('POST',{releaseId:next.releaseId})).status,200);
 const nextApproved=await (await route('GET')).json();
 assert.equal(nextApproved.requestVersion,'4.0.23');
 const nextCheck=await client.updateCheck({channel:'stable',currentVersion:'4.0.22',currentPackVersion:'1.0.0'});
 assert.equal(nextCheck.manifest.releaseId,next.releaseId);
});


test('legacy signed rollback health marks the matching request failed',async()=>{
 const db=new LocalD1(),time=Math.floor(Date.now()/1000);
 const env={DB:db,PROVISION_DB:db};
 const userId=randomUUID(),deviceId=randomUUID(),pc=deviceIdentity(env),releaseId=randomUUID();
 db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
  .run(userId,'otaowner','aa','bb',210000,1,1);
 db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(deviceId,userId,'PC',pc.deviceId,JSON.stringify(pc.publicKey),await sha(pc.publicKey.x+'.'+pc.publicKey.y),1,1);
 // The manual request has a foreign key to its published release.
 db.sqlite.prepare('INSERT INTO linsumi_releases(id,version,channel,platform,architecture,published_at,artifact_url,artifact_size,sha256,signature,signing_key_id,update_type,manifest_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(releaseId,'4.0.29','stable','win32','x64',time,'https://example.invalid/update.zip',1,'a'.repeat(64),'fixture','fixture','patch','{}',time);
 db.sqlite.prepare("INSERT INTO pc_manual_update_requests(device_id,release_id,current_version,target_version,status,requested_by,requested_at,expires_at,updated_at,started_at) VALUES(?,?,?,?,'installing',?,?,?,?,?)")
  .run(deviceId,releaseId,'4.0.20','4.0.29',userId,time-60,time+3600,time-60,time-50);
 db.sqlite.prepare('INSERT INTO pc_update_state(device_id,provision_device_id,update_status,current_version,updated_at) VALUES(?,?,?,?,?)')
  .run(deviceId,pc.deviceId,'available','4.0.20',time-50);
 const owner={id:userId,role:'member'};
 const view=()=>routeReleaseRequest({
  request:new Request(origin+'/api/devices/'+deviceId+'/update'),
  env,path:'/api/devices/'+deviceId+'/update',getSession:async()=>owner,
  json:(data,status=200)=>new Response(JSON.stringify(data),{status}),now:()=>time
 });
 const before=await (await view()).json();
 assert.equal(before.manualStatus,'installing');
 assert.equal(before.progress.stage,'awaiting_report');
 assert.equal(before.targetVersion,'4.0.29');
 const transport=new CloudJobTransport({
  monitorBaseUrl:origin,identity:{deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem},
  fetchFn:(url,init)=>monitorFetch(env,url,init)
 });
 const outcome=await transport.reportHealth({
  schemaVersion:1,currentVersion:'4.0.20',updateStatus:'rolled_back',targetVersion:'4.0.29',
  lastErrorCode:'POST_UPDATE_DOCTOR_FAILED',lastFailureAt:time,
  doctorOk:false,healthStatus:'failed',supervisorHealthy:null,
  doctorRequiredMissing:['library.functional_smoke'],
  updateState:{phase:'rolled_back',downloadBytes:32038,releaseId,errorStage:'health_check'}
 });
 assert.ok(outcome.ok);
 const after=await (await view()).json();
 assert.equal(after.manualStatus,'failed');
 assert.equal(after.progress.stage,'failed');
 assert.equal(after.progress.errorCode,'POST_UPDATE_DOCTOR_FAILED');
 assert.equal(after.progress.errorStage,'health_check');
 assert.deepEqual(after.progress.doctorRequiredMissing,['library.functional_smoke']);
 assert.equal(db.sqlite.prepare('SELECT status FROM pc_manual_update_requests WHERE device_id=?').get(deviceId).status,'failed');
});


// A failed update is terminal. After rollback the next request must select
// the newest cumulative patch from the *installed* base, never chain through
// the failed target (4.0.29).
test('OTA rollback 4.0.29 permits one approved update directly from 4.0.20 to 4.0.30',async()=>{
 const db=new LocalD1(),t=Math.floor(Date.now()/1000);
 const keys=generateKeyPairSync('ed25519');
 const privateKey=keys.privateKey.export({format:'pem',type:'pkcs8'});
 const publicJwk=keys.publicKey.export({format:'jwk'});
 const env={DB:db,PROVISION_DB:db,MONITOR_RELEASE_ADMIN_KEY:adminKey,
  RELEASE_TRUSTED_PUBLIC_JWKS:JSON.stringify({keys:[{id:'linsumi-prod-fixture',channels:['stable'],publicJwk}]})};
 const userId=randomUUID(),deviceId=randomUUID(),pc=deviceIdentity(env);
 db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,?,?)')
  .run(userId,'rollback-next-owner','aa','bb',210000,1,1);
 db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
  .run(deviceId,userId,'Rollback PC',pc.deviceId,JSON.stringify(pc.publicKey),await sha(pc.publicKey.x+'.'+pc.publicKey.y),1,1);
 db.sqlite.prepare('INSERT INTO pc_health_reports(id,device_id,owner_user_id,schema_version,reported_at,payload_json,current_version,update_status,doctor_ok,online) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(randomUUID(),deviceId,userId,1,t,'{}','4.0.20','idle',null,1);
 const release=(version)=>signReleaseManifest({
  releaseId:randomUUID(),version,channel:'stable',platform:'win32',architecture:'x64',
  publishedAt:t,minimumSupportedVersion:'4.0.0',
  artifactUrl:'https://ai.linhsumi.io.vn/updates/'+randomUUID()+'.zip',
  artifactSize:1024,sha256:'b'.repeat(64),signingKeyId:'linsumi-prod-fixture',
  rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[],baseVersion:'4.0.20'},
  updateType:'patch',packVersion:'1.0.0',healthChecks:['doctor'],rollbackPolicy:{automatic:true},
 },privateKey);
 const oldRelease=release('4.0.29'),newRelease=release('4.0.30');
 const publish=async(manifest)=>{
  const res=await monitorFetch(env,origin+'/api/admin/releases/publish',{
   method:'POST',headers:{'content-type':'application/json','x-monitor-release-admin-key':adminKey},
   body:JSON.stringify({manifest})
  });
  assert.equal(res.status,201,await res.text());
 };
 await publish(oldRelease);
 const owner={id:userId,role:'member'};
 const route=async(method,body)=>{
  const response=await routeReleaseRequest({
   request:new Request(origin+'/api/devices/'+deviceId+'/update',{
    method,...(method==='POST'?{headers:{'content-type':'application/json'},body:JSON.stringify(body||{})}:{})
   }),
   env,path:'/api/devices/'+deviceId+'/update',getSession:async()=>owner,
   json:(x,status=200)=>new Response(JSON.stringify(x),{status}),now:()=>t
  });
  return {status:response.status,body:await response.json()};
 };
 const transport=new CloudJobTransport({
  monitorBaseUrl:origin,identity:{deviceId:pc.deviceId,privateKeyPem:pc.privateKeyPem},
  fetchFn:(url,init)=>monitorFetch(env,url,init),
 });
 assert.equal((await route('POST',{releaseId:oldRelease.releaseId})).status,200);
 const first=await transport.updateCheck({channel:'stable',currentVersion:'4.0.20',currentPackVersion:'1.0.0'});
 assert.equal(first.manifest.releaseId,oldRelease.releaseId);
 const rolledBack=await transport.reportHealth({
  schemaVersion:1,currentVersion:'4.0.20',updateStatus:'rolled_back',
  targetVersion:'4.0.29',lastErrorCode:'POST_UPDATE_DOCTOR_FAILED',
  doctorOk:false,healthStatus:'failed',supervisorHealthy:null,
  updateState:{phase:'rolled_back',releaseId:oldRelease.releaseId}
 });
 assert.equal(rolledBack.ok,true);
 assert.equal((await route('GET')).body.manualStatus,'failed');
 await publish(newRelease);
 const next=await route('GET');
 assert.equal(next.body.currentVersion,'4.0.20');
 assert.equal(next.body.latestVersion,'4.0.30');
 assert.equal(next.body.requestVersion,'4.0.29','Old attempt remains historical only');
 assert.equal(next.body.updateAvailable,true);
 assert.equal((await route('POST',{releaseId:newRelease.releaseId})).status,200);
 const nextApproved=(await route('GET')).body;
 assert.equal(nextApproved.manualStatus,'approved');
 assert.equal(nextApproved.requestVersion,'4.0.30');
 assert.equal(nextApproved.currentVersion,'4.0.20');
 const direct=await transport.updateCheck({channel:'stable',currentVersion:'4.0.20',currentPackVersion:'1.0.0'});
 assert.equal(direct.updateAvailable,true);
 assert.equal(direct.manifest.releaseId,newRelease.releaseId);
 assert.equal(direct.manifest.version,'4.0.30');
 assert.equal(direct.manifest.rolloutPolicy.baseVersion,'4.0.20');
});
