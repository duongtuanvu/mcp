import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import worker from '../src/worker.mjs';
import { claimProofMessage } from '../src/device-api.mjs';

const origin = 'https://monitor.linhsumi.io.vn';
const initialPass = 'Initial-password-strong-2026!';
const nextPass = 'Replacement-password-strong-2026!';
const devKey = 'a-local-dev-secret-of-more-than-thirty-two-characters';
class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(fs.readFileSync(new URL('../migration-device-ownership.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(fs.readFileSync(new URL('../migration-device-proof.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(fs.readFileSync(new URL('../migration-account-recovery.sql', import.meta.url), 'utf8'));
    this.sqlite.exec(fs.readFileSync(new URL('../migration-authenticator-2fa.sql', import.meta.url), 'utf8'));
    for(const name of ['migration-activity-events.sql','migration-activity-live.sql','migration-oneclick.sql','migration-ai-jobs.sql','migration-ai-model-management.sql'])this.sqlite.exec(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'));
    // Local substitute for the separate provisioner D1, never production data.
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
  }
  prepare(query) {
    const st = this.sqlite.prepare(query);
    return { bind: (...args) => ({
      first: async () => st.get(...args) ?? null,
      all: async () => ({ results: st.all(...args) }),
      run: async () => ({ meta: { changes: Number(st.run(...args).changes) } })
    }) };
  }
  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.sqlite.exec('COMMIT');
      return results;
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }
}
function req(env, method, url, data, cookie, extraHeaders={}) {
  return worker.fetch(new Request(origin+url,{
    method,
    headers: {
      ...(method==='POST'?{'origin':origin,'content-type':'application/json'}:{}),
      ...(cookie?{cookie}:{}), ...extraHeaders
    },
    body: data ? JSON.stringify(data) : undefined
  }), env);
}
function keypair() {
  const { privateKey, publicKey } = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  return {privateKey, publicKey:publicKey.export({format:'jwk'})};
}
async function setupOwner(env,username) {
  const added = await req(env,'POST','/api/bootstrap',{username,password:initialPass},null,{'x-monitor-bootstrap-key':devKey});
  assert.equal(added.status,201);
  let login=await req(env,'POST','/api/login',{username,password:initialPass});
  assert.equal(login.status,200);
  let cookie=login.headers.get('set-cookie').split(';')[0];
  const update=await req(env,'POST','/api/password',{oldPassword:initialPass,newPassword:nextPass},cookie);
  assert.equal(update.status,200);
  login=await req(env,'POST','/api/login',{username,password:nextPass});
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie').split(';')[0];
  return cookie;
}
async function makeClaim(env,identity) {
  const k=identity.publicKey;
  const fp=(await import('node:crypto')).createHash('sha256').update(JSON.stringify([k.x,k.y])).digest('hex');
  env.PROVISION_DB.sqlite.prepare(
    "INSERT INTO device_registrations(device_id,public_key,key_hash,phase) VALUES(?,?,?,'ready')"
  ).run(identity.provisionDeviceId,JSON.stringify(k),fp);
  const challenge=await req(env,'POST','/api/device-challenges',identity);
  assert.equal(challenge.status,201);
  const c=await challenge.json();
  const signature=sign('sha256', Buffer.from(claimProofMessage(identity.provisionDeviceId,c.challengeId,c.nonce)),
      {key:identity.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const payload={provisionDeviceId:identity.provisionDeviceId,publicKey:identity.publicKey,challengeId:c.challengeId,nonce:c.nonce,signature};
  const answer=await req(env,'POST','/api/device-claims',payload);
  assert.equal(answer.status,201);
  return {claim:await answer.json(),payload};
}
test('device attach, cross-account isolation, one-time claim and recovery rotation',async()=>{
  const DB=new LocalD1(),env={DB,PROVISION_DB:DB,MONITOR_BOOTSTRAP_KEY:devKey};
  const alice=await setupOwner(env,'alice001'),bob=await setupOwner(env,'bobuser1');
  const k1=keypair(),identity1={...k1,provisionDeviceId:randomUUID()};
  const {claim,payload}=await makeClaim(env,identity1);
  assert.match(claim.claimCode,/^[a-f0-9]{32}$/);
  assert.equal((await req(env,'POST','/api/device-claims',payload)).status,403,'replay challenge rejected');
  assert.equal((await req(env,'GET','/api/devices')).status,401,'anonymous cannot list devices');
  let approved=await req(env,'POST','/api/device-claims/approve',{code:claim.claimCode,displayName:'PC Home'},alice);
  assert.equal(approved.status,201);
  const {deviceId}=await approved.json();
  assert.equal((await req(env,'POST','/api/device-claims/approve',{code:claim.claimCode,displayName:'Replay'},alice)).status,409);
  let aliceDevices=await (await req(env,'GET','/api/devices',null,alice)).json();
  assert.equal(aliceDevices.devices.length,1);
  assert.equal(aliceDevices.devices[0].credential_generation,1);
  assert.equal((await (await req(env,'GET','/api/devices',null,bob)).json()).devices.length,0);

  const k2=keypair(),identity2={...k2,provisionDeviceId:randomUUID()};
  const claim2=(await makeClaim(env,identity2)).claim;
  const stolen=await req(env,'POST','/api/device-claims/approve',{code:claim2.claimCode,recoverDeviceId:deviceId},bob);
  assert.equal(stolen.status,404,'another user cannot recover Alice device');
  const recovered=await req(env,'POST','/api/device-claims/approve',{code:claim2.claimCode,recoverDeviceId:deviceId},alice);
  assert.equal(recovered.status,200);
  assert.equal((await recovered.json()).credentialGeneration,2);
  aliceDevices=await (await req(env,'GET','/api/devices',null,alice)).json();
  assert.equal(aliceDevices.devices.length,1,'reinstall does not create a second logical device');
  assert.equal(aliceDevices.devices[0].id,deviceId);
  assert.equal(aliceDevices.devices[0].provision_device_id,identity2.provisionDeviceId);
  assert.equal(aliceDevices.devices[0].credential_generation,2);
  const audit=DB.sqlite.prepare('SELECT count(*) as n FROM device_recovery_audit').get();
  assert.equal(audit.n,1);
  assert.equal((await req(env,'POST','/api/device-claims/approve',{code:claim2.claimCode,recoverDeviceId:deviceId},alice)).status,409);
  DB.sqlite.close();
});
test('bad device signature is denied',async()=>{
  const env={DB:new LocalD1(),MONITOR_BOOTSTRAP_KEY:devKey};
  const k1=keypair(),k2=keypair(),id=randomUUID();
  const response=await req(env,'POST','/api/device-challenges',{provisionDeviceId:id,publicKey:k1.publicKey});
  assert.equal(response.status,201);
  const c=await response.json();
  const forged=sign('sha256',Buffer.from(claimProofMessage(id,c.challengeId,c.nonce)),
    {key:k2.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const rejected=await req(env,'POST','/api/device-claims',{
    provisionDeviceId:id,publicKey:k1.publicKey,challengeId:c.challengeId,nonce:c.nonce,signature:forged
  });
  assert.equal(rejected.status,403);
  env.DB.sqlite.close();
});

test('self-service first account from attested PC, single use and forced password change',async()=>{
  const DB=new LocalD1(),env={DB,PROVISION_DB:DB,MONITOR_BOOTSTRAP_KEY:devKey};
  const pair=keypair(),identity={...pair,provisionDeviceId:randomUUID()};
  const {claim}=await makeClaim(env,identity);
  const created=await req(env,'POST','/api/accounts/from-device',{code:claim.claimCode,displayName:'Home PC'});
  assert.equal(created.status,201);
  const account=await created.json();
  assert.match(account.username,/^ls-[a-f0-9]{14}$/);
  assert.equal(account.mustChangePassword,true);
  assert.ok(account.temporaryPassword.length>=32);
  assert.equal((await req(env,'POST','/api/accounts/from-device',{code:claim.claimCode,displayName:'Replay'})).status,409);
  const login=await req(env,'POST','/api/login',{username:account.username,password:account.temporaryPassword});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await req(env,'GET','/api/devices',null,cookie)).status,403);
  assert.equal((await req(env,'POST','/api/password',
    {oldPassword:account.temporaryPassword,newPassword:'New-secret-password-strong-enough1!'},cookie)).status,200);
  const again=await req(env,'POST','/api/login',
    {username:account.username,password:'New-secret-password-strong-enough1!'});
  assert.equal(again.status,200);
  const devices=await (await req(env,'GET','/api/devices',null,
    again.headers.get('set-cookie').split(';')[0])).json();
  assert.equal(devices.devices.length,1);
  assert.equal(devices.devices[0].display_name,'Home PC');
  DB.sqlite.close();
});

test('device signing key requires independent provisioner attestation',async()=>{
  const DB=new LocalD1(),k1=keypair(),id=randomUUID(),env={DB,MONITOR_BOOTSTRAP_KEY:devKey};
  const challenge=await req(env,'POST','/api/device-challenges',{provisionDeviceId:id,publicKey:k1.publicKey});
  const c=await challenge.json();
  const signature=sign('sha256',Buffer.from(claimProofMessage(id,c.challengeId,c.nonce)),
    {key:k1.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const payload={provisionDeviceId:id,publicKey:k1.publicKey,challengeId:c.challengeId,nonce:c.nonce,signature};
  assert.equal((await req(env,'POST','/api/device-claims',payload)).status,503);
  env.PROVISION_DB=DB;
  assert.equal((await req(env,'POST','/api/device-claims',payload)).status,403);
  const other=keypair().publicKey;
  const fp=(await import('node:crypto')).createHash('sha256')
    .update(JSON.stringify([other.x,other.y])).digest('hex');
  DB.sqlite.prepare("INSERT INTO device_registrations VALUES(?,?,?,'ready')")
    .run(id,JSON.stringify(other),fp);
  assert.equal((await req(env,'POST','/api/device-claims',payload)).status,403);
  DB.sqlite.close();
});

test('recovery code: one-time, rotated, owner-bound and old sessions revoked',async()=>{
  const DB=new LocalD1(),env={DB,PROVISION_DB:DB,MONITOR_BOOTSTRAP_KEY:devKey};
  const pair=keypair(),device={...pair,provisionDeviceId:randomUUID()};
  const {claim}=await makeClaim(env,device);
  const accountResponse=await req(env,'POST','/api/accounts/from-device',{code:claim.claimCode,displayName:'PC Recovery'});
  assert.equal(accountResponse.status,201);
  const account=await accountResponse.json();
  assert.match(account.recoveryCode,/^[a-f0-9]{48}$/);
  const saved=DB.sqlite.prepare('SELECT code_hash FROM account_recovery WHERE user_id=(SELECT id FROM users WHERE username=?)')
    .get(account.username);
  assert.ok(saved?.code_hash);
  assert.notEqual(saved.code_hash,account.recoveryCode,'only a digest is stored');
  const before=await req(env,'POST','/api/login',{username:account.username,password:account.temporaryPassword});
  assert.equal(before.status,200);
  const oldSession=before.headers.get('set-cookie').split(';')[0];
  assert.equal((await req(env,'POST','/api/recovery/reset',{
    username:'nobody1',recoveryCode:account.recoveryCode,newPassword:'Super-new-account-password-001!'
  })).status,401);
  assert.equal((await req(env,'POST','/api/recovery/reset',{
    username:account.username,recoveryCode:'0'.repeat(48),newPassword:'Super-new-account-password-001!'
  })).status,401);
  const reset=await req(env,'POST','/api/recovery/reset',{
    username:account.username,recoveryCode:account.recoveryCode,newPassword:'Super-new-account-password-001!'
  });
  assert.equal(reset.status,200);
  const rotated=await reset.json();
  assert.match(rotated.recoveryCode,/^[a-f0-9]{48}$/);
  assert.notEqual(rotated.recoveryCode,account.recoveryCode);
  assert.equal((await req(env,'GET','/api/me',null,oldSession)).status,401,'old session revoked');
  assert.equal((await req(env,'POST','/api/login',{
    username:account.username,password:account.temporaryPassword
  })).status,401,'old password revoked');
  assert.equal((await req(env,'POST','/api/recovery/reset',{
    username:account.username,recoveryCode:account.recoveryCode,newPassword:'Attacker-password-12345678!'
  })).status,401,'used recovery code cannot be replayed');
  const login=await req(env,'POST','/api/login',{
    username:account.username,password:'Super-new-account-password-001!'
  });
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const rotate=await req(env,'POST','/api/recovery/rotate',{
    password:'Super-new-account-password-001!'
  },cookie);
  assert.equal(rotate.status,200);
  const manually=await rotate.json();
  assert.match(manually.recoveryCode,/^[a-f0-9]{48}$/);
  assert.equal((await req(env,'GET','/api/me',null,cookie)).status,401,'rotation revokes session');
  assert.equal((await req(env,'POST','/api/recovery/reset',{
    username:account.username,recoveryCode:rotated.recoveryCode,newPassword:'Attacker-password-12345678!'
  })).status,401,'previous rotated code revoked');
  assert.equal((await req(env,'POST','/api/recovery/reset',{
    username:account.username,recoveryCode:manually.recoveryCode,newPassword:'Final-recovered-password-123456!'
  })).status,200);
  DB.sqlite.close();
});
