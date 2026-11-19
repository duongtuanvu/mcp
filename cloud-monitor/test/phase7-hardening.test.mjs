import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import worker from '../src/worker.mjs';
import { sha } from '../src/monitor-security.mjs';
import { deviceIdentity } from './live-fixture.mjs';
import { CloudJobTransport } from '../../extensions/ai-runner-v4/client/cloud-transport.mjs';
import { signAgentRequest } from '../../extensions/ai-runner-v4/client/agent-sign.mjs';
import { signReleaseManifest } from '../../extensions/ai-runner-v4/lib/release-sign-node.mjs';

const origin = 'https://phase7.example.invalid';
const adminKey = 'phase7-admin-secret-at-least-thirty-two-characters';
const pem = fs.readFileSync(new URL('./fixtures/release-signing-key.pem', import.meta.url), 'utf8');
class LocalD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    for (const file of ['schema.sql', 'migration-device-ownership.sql', 'migration-device-proof.sql', 'migration-account-recovery.sql', 'migration-authenticator-2fa.sql', 'migration-activity-events.sql', 'migration-activity-live.sql', 'migration-oneclick.sql', 'migration-ai-jobs.sql', 'migration-ai-model-management.sql', 'migration-ai-byok.sql', 'migration-chat-history.sql', 'migration-release-health.sql', 'migration-manual-ota.sql']) this.sqlite.exec(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
    this.sqlite.exec('CREATE TABLE device_registrations(device_id TEXT PRIMARY KEY, public_key TEXT, key_hash TEXT, phase TEXT)');
  }
  prepare(sql) {
    const st = this.sqlite.prepare(sql);
    const bound = (...args) => ({ first: async () => st.get(...args) || null, all: async () => ({ results: st.all(...args) }), run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }) });
    return { ...bound(), bind: bound };
  }
}
function call(env, url, { method = 'GET', data, headers = {} } = {}) {
  return worker.fetch(new Request(origin + url, { method, headers: { origin, 'content-type': 'application/json', ...headers }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }), env);
}
async function fixture() {
  const db = new LocalD1(), env = { DB: db, PROVISION_DB: db, MONITOR_RELEASE_ADMIN_KEY: adminKey, MONITOR_ADMIN_USERNAMES: 'admin7' };
  const users = [];
  for (const username of ['owner7', 'other7', 'admin7']) {
    const id = randomUUID(), token = (users.length + 1).toString().repeat(64);
    db.sqlite.prepare('INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,0,1,1)').run(id, username, 'aa', 'bb', 210000);
    db.sqlite.prepare('INSERT INTO sessions(id_hash,user_id,created_at,expires_at) VALUES(?,?,1,?)').run(await sha(token), id, Math.floor(Date.now() / 1000) + 3600);
    users.push({ id, username, cookie: 'ls_monitor=' + token });
  }
  db.sqlite.prepare("UPDATE users SET role='admin' WHERE username='admin7'").run();
  const identity = deviceIdentity(env), id = randomUUID();
  db.sqlite.prepare('INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) VALUES(?,?,?,?,?,?,1,1)').run(id, users[0].id, 'Phase7 PC', identity.deviceId, JSON.stringify(identity.publicKey), await sha(identity.publicKey.x + '.' + identity.publicKey.y));
  const transport = new CloudJobTransport({ monitorBaseUrl: origin, identity: { deviceId: identity.deviceId, privateKeyPem: identity.privateKeyPem }, fetchFn: (url, init) => worker.fetch(new Request(url, init), env) });
  return { db, env, users, identity, id, transport };
}
// Existing release-selection tests exercise the explicitly owner-approved manual OTA flow.
function approveManual({db,users,id}, release) {
  const t=Math.floor(Date.now()/1000);
  db.sqlite.prepare(
    "INSERT INTO pc_manual_update_requests(device_id,release_id,current_version,target_version,status,requested_by,requested_at,expires_at,updated_at) VALUES(?,?,?,?,'approved',?,?,?,?) " +
    "ON CONFLICT(device_id) DO UPDATE SET release_id=excluded.release_id,current_version=excluded.current_version,target_version=excluded.target_version,status='approved',requested_at=excluded.requested_at,expires_at=excluded.expires_at,updated_at=excluded.updated_at"
  ).run(id,release.releaseId,'4.0.0',release.version,users[0].id,t,t+900,t);
}
const manifest = (overrides = {}) => signReleaseManifest({ releaseId: randomUUID(), version: '4.0.1', channel: 'staging', platform: 'win32', architecture: 'x64', publishedAt: Math.floor(Date.now() / 1000), minimumSupportedVersion: '4.0.0', artifactUrl: 'https://example.invalid/a.zip', artifactSize: 100, sha256: 'a'.repeat(64), signingKeyId: 'linsumi-staging-test-ed25519', rolloutPolicy: { percent: 100, paused: false, pilotDeviceIds: [] }, updateType: 'patch', healthChecks: ['doctor'], rollbackPolicy: { automatic: true }, ...overrides }, pem);
const adminHeaders = { 'x-monitor-release-admin-key': adminKey };

test('Admin PC route and details enforce Admin authorization; users only see their own status', async () => {
  const { env, users, id } = await fixture();
  for (const url of ['/api/admin/pcs', '/api/admin/pcs/' + id, '/api/admin/releases']) {
    assert.equal((await call(env, url)).status, 401);
    assert.equal((await call(env, url, { headers: { cookie: users[0].cookie } })).status, 401);
    assert.equal((await call(env, url, { headers: { cookie: users[2].cookie } })).status, 200);
  }
  assert.equal((await call(env, '/api/admin/pcs', { headers: adminHeaders })).status, 200);
  // An ENV username must never grant Release Admin after role demotion.
  env.MONITOR_ADMIN_USERNAMES += ',owner7';
  assert.equal((await call(env, '/api/admin/pcs', { headers: {cookie:users[0].cookie} })).status,401);
  env.DB.sqlite.prepare("UPDATE users SET role='member' WHERE username='admin7'").run();
  assert.equal((await call(env, '/api/admin/releases', { headers: {cookie:users[2].cookie} })).status,401);
  env.DB.sqlite.prepare("UPDATE users SET role='admin' WHERE username='admin7'").run();
  assert.equal((await call(env, `/api/devices/${id}/status`, { headers: { cookie: users[1].cookie } })).status, 404);
  const own = await (await call(env, `/api/devices/${id}/status`, { headers: { cookie: users[0].cookie } })).json();
  assert.equal(own.healthStatus, 'offline');
  const reserved = 'reservedadmin7';
  env.MONITOR_ADMIN_USERNAMES += ',' + reserved;
  env.DB.sqlite.prepare('UPDATE users SET must_change_username=1 WHERE id=?').run(users[0].id);
  const credentials = await call(env, '/api/setup/credentials', { method: 'POST', headers: { cookie: users[0].cookie }, data: { username: reserved, password: 'Test-password-at-least-eighteen-characters1!' } });
  assert.equal(credentials.status, 403);
  assert.equal((await credentials.json()).error, 'reserved_username');
});

test('publish, pause, rollout, revoke and immutable IDs; staging key never publishes stable', async () => {
  const setup = await fixture(); const { env, transport } = setup; const m = manifest();
  const publish = data => call(env, '/api/admin/releases/publish', { method: 'POST', headers: adminHeaders, data: { manifest: data } });
  assert.equal((await publish(manifest({ channel: 'stable' }))).status, 400);
  env.RELEASE_TRUSTED_PUBLIC_JWKS = JSON.stringify({ keys: [{ id: 'production-key', channels: ['stable'], publicJwk: { kty: 'OKP', crv: 'Ed25519', x: 'XYje2aZt7rznabwMjwHvKh1N0DYo0pbMkn8ZIE4X1NQ' } }] });
  assert.equal((await publish(manifest({ channel: 'stable', signingKeyId: 'production-key' }))).status, 400);
  delete env.RELEASE_TRUSTED_PUBLIC_JWKS;
  assert.equal((await publish(m)).status, 201);
  assert.equal((await publish(signReleaseManifest({ ...m, version: '4.0.2' }, pem))).status, 409);
  // Authorization guard: a release is visible only after owner manual approval.
  // Unauthorised installation must not leak a manifest to the legacy Core.
  const check = () => transport.updateCheck({ channel: 'staging', currentVersion: '4.0.0' });
  assert.equal((await check()).updateAvailable, false);
  approveManual(setup,m);
  assert.equal((await check()).updateAvailable, true);
  const control = (action, data = {}) => call(env, `/api/admin/releases/${m.releaseId}/${action}`, { method: 'POST', headers: adminHeaders, data });
  assert.equal((await control('pause')).status, 200); assert.equal((await check()).updateAvailable, false);
  assert.equal((await control('pause', { paused: false })).status, 200);
  assert.equal((await control('rollout', { percent: 101, pilotDeviceIds: [] })).status, 400);
  assert.equal((await control('rollout', { percent: 0, pilotDeviceIds: [] })).status, 200); assert.equal((await check()).updateAvailable, false);
  assert.equal((await control('rollout', { percent: 100, pilotDeviceIds: [randomUUID()] })).status, 200); assert.equal((await check()).updateAvailable, false);
  assert.equal((await control('rollout', { percent: 100, pilotDeviceIds: [] })).status, 200); assert.equal((await check()).updateAvailable, true);
  assert.equal((await control('revoke')).status, 200); assert.equal((await check()).updateAvailable, false);
  assert.equal((await publish(m)).status, 409);
  assert.equal((await control('pause', { paused: false })).status, 409);
  assert.equal((await control('rollout', { percent: 100, pilotDeviceIds: [] })).status, 409);
});

test('skills release selection uses pack semver even when application version matches', async () => {
  const setup = await fixture(); const {env,transport}=setup;
  const m = manifest({ version: '4.0.0', updateType: 'skills', packVersion: '1.2.0' });
  assert.equal((await call(env, '/api/admin/releases/publish', { method: 'POST', headers: adminHeaders, data: { manifest: m } })).status, 201);
  approveManual(setup,m);
  assert.equal((await transport.updateCheck({ channel: 'staging', currentVersion: '4.0.0', currentPackVersion: '1.1.0' })).updateAvailable, true);
  assert.equal((await transport.updateCheck({ channel: 'staging', currentVersion: '4.0.0', currentPackVersion: '1.2.0' })).updateAvailable, false);
  assert.equal((await transport.updateCheck({ channel: 'staging', currentVersion: '4.0.1', currentPackVersion: '1.1.0' })).updateAvailable, false);
});

test('new pilot, paused or unsupported releases do not starve another eligible release',async()=>{
  const setup=await fixture(); const {env,transport,id,db}=setup;
  const publish=async m=>assert.equal((await call(env,'/api/admin/releases/publish',{method:'POST',headers:adminHeaders,data:{manifest:m}})).status,201);
  const older=manifest(),pilot=manifest({version:'4.0.2',rolloutPolicy:{percent:100,paused:false,pilotDeviceIds:[randomUUID()]}});
  await publish(older);await publish(pilot);
  approveManual(setup,older);
  const check=()=>transport.updateCheck({channel:'staging',currentVersion:'4.0.0'});
  assert.equal((await check()).manifest.releaseId,older.releaseId);
  await call(env,`/api/admin/releases/${pilot.releaseId}/rollout`,{method:'POST',headers:adminHeaders,data:{percent:100,pilotDeviceIds:[id]}});
  approveManual(setup,pilot);
  assert.equal((await check()).manifest.releaseId,pilot.releaseId);
  await call(env,`/api/admin/releases/${pilot.releaseId}/pause`,{method:'POST',headers:adminHeaders,data:{paused:true}});
  approveManual(setup,older);
  assert.equal((await check()).manifest.releaseId,older.releaseId);
  await publish(manifest({version:'4.0.3',minimumSupportedVersion:'4.0.2'}));
  assert.equal((await check()).manifest.releaseId,older.releaseId);
  db.sqlite.prepare('UPDATE pc_update_state SET pinned_hold=1 WHERE device_id=?').run(id);
  assert.equal((await check()).updateAvailable,false);
});

test('health preserves null, reports unknown/degraded/failed/healthy/offline, and exposes Admin history', async () => {
  const { env, db, users, id, transport } = await fixture();
  const own = () => call(env, `/api/devices/${id}/status`, { headers: { cookie: users[0].cookie } }).then(r => r.json());
  for (const [doctorOk, healthStatus] of [[null, 'unknown'], [false, 'degraded'], [false, 'failed'], [true, 'healthy']]) {
    db.sqlite.exec('DELETE FROM pc_health_reports');
    await transport.reportHealth({ schemaVersion: 1, currentVersion: '4.0.0', updateStatus: 'idle', doctorOk, healthStatus, supervisorHealthy: true, skillIntegrityStatus: 'unknown' });
    assert.equal((await own()).healthStatus, healthStatus);
    if (doctorOk === null) assert.equal(db.sqlite.prepare('SELECT doctor_ok FROM pc_health_reports').get().doctor_ok, null);
  }
  const detail = await (await call(env, `/api/admin/pcs/${id}`, { headers: adminHeaders })).json();
  assert.equal(detail.healthHistory[0].report.healthStatus, 'healthy');
  db.sqlite.exec('UPDATE pc_health_reports SET reported_at=1'); assert.equal((await own()).healthStatus, 'offline');
  await assert.rejects(transport.reportHealth({ schemaVersion: 1, doctorOk: null, extra: 'a'.repeat(9000) }), e => e.status === 413);
  await assert.rejects(transport.reportHealth({ schemaVersion: 1, doctorOk: null, healthStatus: 'healthy' }), e => e.status === 400);
});

test('latest health wins within the same second and Doctor phase remains updating',async()=>{
  const {env,db,users,id,transport}=await fixture();
  const report={schemaVersion:1,currentVersion:'4.0.0',supervisorHealthy:true,updateStatus:'idle'};
  await transport.reportHealth({...report,doctorOk:false,healthStatus:'failed'});
  await transport.reportHealth({...report,doctorOk:true,healthStatus:'healthy'});
  db.sqlite.prepare('UPDATE pc_health_reports SET reported_at=?').run(Math.floor(Date.now()/1000));
  const own=()=>call(env,`/api/devices/${id}/status`,{headers:{cookie:users[0].cookie}}).then(r=>r.json());
  assert.equal((await own()).userStatus,'ready');
  await transport.reportHealth({...report,doctorOk:null,healthStatus:'unknown',updateStatus:'health_check'});
  assert.equal((await own()).userStatus,'updating');
});

test('health payload tampering and sessions from another PC/previous owner are rejected', async () => {
  const { env, db, transport, identity, users, id } = await fixture();
  await transport.ensureSession();
  const report = { schemaVersion: 1, doctorOk: null, healthStatus: 'unknown' };
  const signed = signAgentRequest(identity.privateKeyPem, 'health', identity.deviceId, '', { report });
  const tampered = await call(env, '/api/ai/agent/health', { method: 'POST', data: { ...signed, sessionToken: transport.sessionToken, report: { ...report, doctorOk: true } } });
  assert.equal(tampered.status, 403);
  const legacy = signAgentRequest(identity.privateKeyPem, 'update-check', identity.deviceId);
  const legacyCheck = await call(env, '/api/ai/agent/update/check', { method: 'POST', data: { ...legacy, sessionToken: transport.sessionToken, channel: 'staging', currentVersion: '4.0.0' } });
  assert.equal(legacyCheck.status, 200, 'older V4 clients can still obtain the hardened client');
  db.sqlite.prepare('UPDATE monitor_devices SET owner_user_id=? WHERE id=?').run(users[1].id, id);
  const fresh = signAgentRequest(identity.privateKeyPem, 'health', identity.deviceId, '', { report });
  const oldSession = await call(env, '/api/ai/agent/health', { method: 'POST', data: { ...fresh, sessionToken: transport.sessionToken, report } });
  assert.equal(oldSession.status, 401);
});
