import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, randomUUID } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import { makeEnv, seedUser, seedDevice, req } from './live-fixture.mjs';

const cookieOf = response => response.headers.get('set-cookie')?.split(';')[0] || '';
const roles = ['admin', 'member'];

for (const role of roles) {
  test(`must_change_password blocks ${role} API access server-side`, async () => {
    const env = makeEnv();
    const user = seedUser(env, `blocked_${role}`);
    const device = seedDevice(env, user);
    const db = env.DB.sqlite;
    db.prepare('UPDATE users SET must_change_password=1,role=? WHERE id=?').run(role,user.id);
    const victim = seedUser(env, `other_${role}`);

    const blocked = [
      ['/api/ai/models', 'GET'],
      ['/api/ai/credits', 'GET'],
      ['/api/admin/ai/users', 'GET'],
      ['/api/admin/ai/models', 'GET'],
      ['/api/admin/releases', 'GET'],
      ['/api/ai/conversations', 'GET'],
      ['/api/connections', 'GET'],
      ['/api/2fa/status', 'GET'],
      ['/api/ai/ws/viewer?deviceId='+device.logicalDeviceId, 'GET'],
      ['/api/ai/jobs/'+randomUUID()+'/artifacts', 'GET'],
      ['/api/ai/jobs', 'POST', {deviceId:device.logicalDeviceId,prompt:'attempt to run AI'}],
      ['/api/admin/ai/users/role', 'POST', {userId:victim.id,role:'admin'}],
      ['/api/ai/models/selection', 'PUT', {provider:null,model:null}],
      ['/api/ai/conversations/'+randomUUID()+'/delete','POST',{}],
    ];
    for (const [path,method,body] of blocked) {
      const response = await req(env,path,{method,body,cookie:user.cookie});
      assert.equal(response.status,403,`${role} ${method} ${path}`);
      assert.equal((await response.json()).error,'password_change_required',path);
    }
    assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get(victim.id).role,'member');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_jobs WHERE owner_user_id=?').get(user.id).n,0);
    const me = await req(env,'/api/me',{cookie:user.cookie});
    assert.equal(me.status,200);
    assert.equal((await me.json()).mustChangePassword,true);
    assert.equal((await req(env,'/api/password',{method:'GET',cookie:user.cookie})).status,403);
    assert.equal((await req(env,'/api/logout',{method:'POST',body:{},cookie:user.cookie})).status,200);
    assert.equal((await req(env,'/api/me',{cookie:user.cookie})).status,401);
  });
}

test('password rotation works and revoked old session cannot call admin endpoints',async()=>{
  const env=makeEnv(),db=env.DB.sqlite;
  env.MONITOR_BOOTSTRAP_KEY='bootstrap-key-for-forced-password-regression-2026';
  const username='rotateadmin',oldPassword='Old#Strong2026Pass',newPassword='New#Strong2026Pass';
  assert.equal((await req(env,'/api/bootstrap',{method:'POST',body:{username,password:oldPassword},headers:{'x-monitor-bootstrap-key':env.MONITOR_BOOTSTRAP_KEY}})).status,201);
  db.prepare("UPDATE users SET role='admin' WHERE username=?").run(username);
  const first=await req(env,'/api/login',{method:'POST',body:{username,password:oldPassword}});
  assert.equal(first.status,200);
  const oldCookie=cookieOf(first);
  assert.ok(oldCookie);
  assert.equal((await req(env,'/api/admin/ai/users',{cookie:oldCookie})).status,403);
  const changed=await req(env,'/api/password',{method:'POST',body:{oldPassword,newPassword},cookie:oldCookie});
  assert.equal(changed.status,200);
  assert.equal((await changed.json()).reauthenticate,true);
  assert.equal((await req(env,'/api/me',{cookie:oldCookie})).status,401);
  assert.equal((await req(env,'/api/admin/ai/users',{cookie:oldCookie})).status,401);
  const relogin=await req(env,'/api/login',{method:'POST',body:{username,password:newPassword}});
  assert.equal(relogin.status,200);
  const freshCookie=cookieOf(relogin);
  assert.equal((await relogin.json()).mustChangePassword,false);
  assert.equal((await req(env,'/api/admin/ai/users',{cookie:freshCookie})).status,200);
});

test('new PC onboarding with must_change_username retains its credentials flow', async()=>{
  const env=makeEnv(),user=seedUser(env,'pending_setup');
  env.DB.sqlite.prepare('UPDATE users SET must_change_username=1,must_change_password=1 WHERE id=?').run(user.id);
  assert.equal((await req(env,'/api/me',{cookie:user.cookie})).status,200);
  // Preserve the existing username+password one-time setup route, even with both flags.
  const setup=await req(env,'/api/setup/credentials',{method:'POST',body:{},cookie:user.cookie});
  assert.notEqual((await setup.json()).error,'password_change_required');
  assert.equal((await req(env,'/api/admin/ai/users',{cookie:user.cookie})).status,403);
  assert.equal((await req(env,'/api/ai/jobs',{method:'POST',body:{deviceId:randomUUID(),prompt:'blocked'},cookie:user.cookie})).status,403);
});
