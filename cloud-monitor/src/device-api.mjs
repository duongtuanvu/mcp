// Cloud Monitor device ownership (read-only dashboard). No MCP/desktop control endpoints.
import {PASSWORD_ITERATIONS} from './auth-policy.mjs';
const enc = new TextEncoder();
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const codeRe = /^[a-f0-9]{32}$/i;
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const keyValid = k => k && typeof k === 'object' && !Array.isArray(k)
  && Object.keys(k).sort().join(',') === 'crv,kty,x,y'
  && k.kty === 'EC' && k.crv === 'P-256'
  && typeof k.x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k.x)
  && typeof k.y === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k.y);
const fingerprint = k => digest(k.x + '.' + k.y);
import {claimProofMessage} from './claim-protocol.mjs';
export {claimProofMessage} from './claim-protocol.mjs';

export async function verifyClaimProof(publicKey, signature, message) {
  if (!keyValid(publicKey) || typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  try {
    const decoded = atob(signature.replaceAll('-', '+').replaceAll('_', '/') + '==');
    if (decoded.length !== 64) return false;
    const bytes = Uint8Array.from(decoded, c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('jwk', { ...publicKey, ext: true },
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' },
      key, bytes, enc.encode(message));
  } catch { return false; }
}

async function challengeLimit(env, request, now) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const bucket = await digest('device-challenge|' + ip);
  const window = Math.floor(now / 3600) * 3600;
  const result = await env.DB.prepare(
    'INSERT INTO login_attempts(bucket,window_start,attempts) VALUES(?,?,1) ' +
    'ON CONFLICT(bucket,window_start) DO UPDATE SET attempts=attempts+1 RETURNING attempts'
  ).bind(bucket, window).first();
  return result && result.attempts <= 30;
}
function deviceInput(data) {
  return data && uuidRe.test(data.provisionDeviceId) && keyValid(data.publicKey);
}
function successChanges(result) { return result?.meta?.changes === 1; }
function safeName(value) { return typeof value === 'string' ? value.trim() : ''; }

// Returns Response for recognized routes, null for unrelated URLs.
export async function routeDeviceRequest({ request, env, path, readBody, getSession, hashPassword, json, now }) {
  const verb = request.method;
  if (path === '/api/device-challenges' && verb === 'POST') {
    const input = await readBody(request), t = now();
    if (!deviceInput(input)) return json({ error: 'invalid_device_identity' }, 400);
    if (!await challengeLimit(env, request, t)) return json({ error: 'too_many_attempts' }, 429);
    const id = crypto.randomUUID(), nonce = randomHex(32), fp = await fingerprint(input.publicKey);
    await env.DB.prepare(
      'INSERT INTO device_proof_challenges(id,provision_device_id,key_fingerprint,nonce_hash,created_at,expires_at) VALUES(?,?,?,?,?,?)'
    ).bind(id, input.provisionDeviceId, fp, await digest(nonce), t, t + 180).run();
    return json({ challengeId: id, nonce, expiresAt: t + 180 }, 201);
  }

  if (path === '/api/device-claims' && verb === 'POST') {
    const input = await readBody(request), t = now();
    if (!deviceInput(input) || !uuidRe.test(input.challengeId) ||
        typeof input.nonce !== 'string' || !/^[a-f0-9]{64}$/.test(input.nonce)) {
      return json({ error: 'invalid_claim' }, 400);
    }
    const fp = await fingerprint(input.publicKey);
    const row = await env.DB.prepare(
      'SELECT id FROM device_proof_challenges WHERE id=? AND provision_device_id=? AND key_fingerprint=? ' +
      'AND nonce_hash=? AND consumed_at IS NULL AND expires_at>=?'
    ).bind(input.challengeId, input.provisionDeviceId, fp, await digest(input.nonce), t).first();
    if (!row) return json({ error: 'challenge_expired_or_used' }, 403);
    if (!await verifyClaimProof(input.publicKey, input.signature,
      claimProofMessage(input.provisionDeviceId, input.challengeId, input.nonce))) {
      return json({ error: 'invalid_device_signature' }, 403);
    }
    // Trust anchor: separate provisioner registry, not self-asserted deviceId or submitted JWK.
    // Fail closed unless the Monitor Worker has a server-side PROVISION_DB binding.
    if (!env.PROVISION_DB) return json({ error: 'provisioner_attestation_unavailable' }, 503);
    const registered = await env.PROVISION_DB.prepare(
      'SELECT public_key,key_hash,phase FROM device_registrations WHERE device_id=?'
    ).bind(input.provisionDeviceId).first();
    let pinnedKey=null;
    try { pinnedKey=JSON.parse(registered?.public_key || 'null'); } catch {}
    const pinnedHash=await digest(JSON.stringify([input.publicKey.x,input.publicKey.y]));
    if (!registered || registered.phase!=='ready' ||
        !keyValid(pinnedKey) || registered.key_hash!==pinnedHash ||
        pinnedKey.x!==input.publicKey.x || pinnedKey.y!==input.publicKey.y) {
      return json({ error: 'unregistered_or_mismatched_device' }, 403);
    }
    const consumed = await env.DB.prepare(
      'UPDATE device_proof_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>=?'
    ).bind(t, input.challengeId, t).run();
    if (!successChanges(consumed)) return json({ error: 'challenge_expired_or_used' }, 409);
    const code = randomHex(16), id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO device_claims(id,code_hash,provision_device_id,public_key_jwk,key_fingerprint,expires_at,created_at,purpose) " +
      "VALUES(?,?,?,?,?,?,?,'attach')"
    ).bind(id, await digest(code), input.provisionDeviceId,
      JSON.stringify(input.publicKey), fp, t + 600, t).run();
    return json({ claimCode: code, expiresAt: t + 600 }, 201);
  }

  if (path === '/api/accounts/from-device' && verb === 'POST') {
    // First-time self-service signup. No global bootstrap secret may be distributed with the installer.
    // The claim is only issued after a challenge signed by a key pinned in provisioning D1.
    const input = await readBody(request), t = now();
    const code = typeof input?.code === 'string' ? input.code.toLowerCase() : '';
    const displayName = safeName(input?.displayName);
    if (!codeRe.test(code) || !displayName || displayName.length > 64)
      return json({ error: 'invalid_registration' }, 400);
    if (!await challengeLimit(env, request, t))
      return json({ error: 'too_many_attempts' }, 429);
    const codeHash = await digest(code);
    const claim = await env.DB.prepare(
      'SELECT id,provision_device_id FROM device_claims WHERE code_hash=? AND consumed_at IS NULL AND expires_at>=?'
    ).bind(codeHash, t).first();
    if (!claim) return json({ error: 'claim_expired_or_used' }, 409);
    const linked = await env.DB.prepare(
      'SELECT id FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL'
    ).bind(claim.provision_device_id).first();
    if (linked) return json({ error: 'device_already_linked' }, 409);
    const userId=crypto.randomUUID(),deviceId=crypto.randomUUID();
    const username='ls-'+randomHex(7),temporaryPassword=randomHex(24),salt=randomHex(16);
    const recoveryCode=randomHex(24),recoveryHash=await digest('linsumi-monitor-recovery-v1|'+recoveryCode);
    const iterations=PASSWORD_ITERATIONS, pwHash=await hashPassword(temporaryPassword,salt,iterations);
    // D1 batch is transactional. A consumed claim cannot create another active device.
    // Any INSERT constraint failure rolls back the entire batch.
    const results=await env.DB.batch([
      env.DB.prepare('UPDATE device_claims SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>=?')
        .bind(t,claim.id,t),
      env.DB.prepare(
        'INSERT INTO users(id,username,password_salt,password_hash,password_iterations,must_change_password,created_at,updated_at) ' +
        'SELECT ?,?,?,?,?,1,?,? FROM device_claims WHERE id=? AND consumed_at=? AND approved_by_user_id IS NULL'
      ).bind(userId,username,salt,pwHash,iterations,t,t,claim.id,t),
      env.DB.prepare('INSERT INTO account_recovery(user_id,code_hash,rotated_at,rotation_nonce) SELECT id,?,?,? FROM users WHERE id=?')
        .bind(recoveryHash,t,crypto.randomUUID(),userId),
      env.DB.prepare(
        'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,public_key_jwk,key_fingerprint,created_at,updated_at) ' +
        'SELECT ?,?,?,provision_device_id,public_key_jwk,key_fingerprint,?,? FROM device_claims WHERE id=? AND consumed_at=? AND approved_by_user_id IS NULL'
      ).bind(deviceId,userId,displayName,t,t,claim.id,t),
      env.DB.prepare(
        'UPDATE device_claims SET approved_by_user_id=?,device_id=? WHERE id=? AND consumed_at=? ' +
        'AND EXISTS(SELECT 1 FROM monitor_devices WHERE id=? AND owner_user_id=?)'
      ).bind(userId,deviceId,claim.id,t,deviceId,userId)
    ]);
    if (!results.every(successChanges)) return json({ error: 'claim_race_or_expired' }, 409);
    return json({ username, temporaryPassword, recoveryCode, deviceId, mustChangePassword:true },201);
  }

  if (path === '/api/devices' && verb === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    if (user.must_change_password) return json({ error: 'password_change_required' }, 403);
    const rows = await env.DB.prepare(
      'SELECT id,display_name,provision_device_id,credential_generation,online_at,created_at ' +
      'FROM monitor_devices WHERE owner_user_id=? AND disabled_at IS NULL ORDER BY created_at DESC'
    ).bind(user.id).all();
    return json({ devices: rows.results || [] });
  }

  if (path === '/api/device-claims/approve' && verb === 'POST') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    if (user.must_change_password) return json({ error: 'password_change_required' }, 403);
    const input = await readBody(request), t = now();
    const code = typeof input?.code === 'string' ? input.code.toLowerCase() : '';
    const displayName = safeName(input?.displayName);
    const recovery = input?.recoverDeviceId;
    if (!codeRe.test(code) || (recovery !== undefined && !uuidRe.test(recovery)) ||
        (!recovery && (displayName.length < 1 || displayName.length > 64))) {
      return json({ error: 'invalid_approval' }, 400);
    }
    const claim = await env.DB.prepare(
      'SELECT id,provision_device_id,public_key_jwk,key_fingerprint ' +
      'FROM device_claims WHERE code_hash=? AND consumed_at IS NULL AND expires_at>=?'
    ).bind(await digest(code), t).first();
    if (!claim) return json({ error: 'claim_expired_or_used' }, 409);
    const existing = await env.DB.prepare(
      'SELECT id FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL'
    ).bind(claim.provision_device_id).first();
    if (existing && existing.id !== recovery) return json({ error: 'device_already_linked' }, 409);

    if (!recovery) {
      const id = crypto.randomUUID();
      const result = await env.DB.batch([
        env.DB.prepare(
          'INSERT INTO monitor_devices(id,owner_user_id,display_name,provision_device_id,' +
          'public_key_jwk,key_fingerprint,created_at,updated_at) ' +
          'SELECT ?,?,?,?,?,?,?,? FROM device_claims ' +
          'WHERE id=? AND consumed_at IS NULL AND expires_at>=?'
        ).bind(id, user.id, displayName, claim.provision_device_id,
          claim.public_key_jwk, claim.key_fingerprint, t, t, claim.id, t),
        env.DB.prepare(
          'UPDATE device_claims SET consumed_at=?,approved_by_user_id=?,device_id=? ' +
          'WHERE id=? AND consumed_at IS NULL AND expires_at>=? ' +
          'AND EXISTS(SELECT 1 FROM monitor_devices WHERE id=? AND owner_user_id=?)'
        ).bind(t, user.id, id, claim.id, t, id, user.id)
      ]);
      if (!result.every(successChanges)) return json({ error: 'claim_race_or_expired' }, 409);
      return json({ deviceId: id, action: 'attached' }, 201);
    }

    // The account owner, not a hardware fingerprint, chooses which old logical PC to recover.
    const old = await env.DB.prepare(
      'SELECT id,provision_device_id,key_fingerprint,credential_generation FROM monitor_devices ' +
      'WHERE id=? AND owner_user_id=? AND disabled_at IS NULL'
    ).bind(recovery, user.id).first();
    if (!old) return json({ error: 'device_not_owned' }, 404);
    const auditId = crypto.randomUUID();
    const result = await env.DB.batch([
      env.DB.prepare(
        'UPDATE monitor_devices SET provision_device_id=?,public_key_jwk=?,key_fingerprint=?,' +
        'credential_generation=credential_generation+1,updated_at=? ' +
        'WHERE id=? AND owner_user_id=? AND disabled_at IS NULL AND credential_generation=? ' +
        'AND EXISTS(SELECT 1 FROM device_claims WHERE id=? AND consumed_at IS NULL AND expires_at>=?)'
      ).bind(claim.provision_device_id, claim.public_key_jwk, claim.key_fingerprint, t,
        recovery, user.id, old.credential_generation, claim.id, t),
      env.DB.prepare(
        "UPDATE device_claims SET consumed_at=?,approved_by_user_id=?,device_id=?,purpose='recover',requested_recovery_id=? " +
        'WHERE id=? AND consumed_at IS NULL AND expires_at>=? ' +
        'AND EXISTS(SELECT 1 FROM monitor_devices WHERE id=? AND owner_user_id=? ' +
        'AND provision_device_id=? AND key_fingerprint=?)'
      ).bind(t, user.id, recovery, recovery, claim.id, t, recovery,
        user.id, claim.provision_device_id, claim.key_fingerprint),
      env.DB.prepare(
        'INSERT INTO device_recovery_audit(id,device_id,owner_user_id,old_provision_device_id,' +
        'new_provision_device_id,old_key_fingerprint,new_key_fingerprint,occurred_at,claim_id) ' +
        'SELECT ?,?,?,?,?,?,?,?,? FROM device_claims WHERE id=? AND consumed_at=? ' +
        'AND approved_by_user_id=? AND device_id=? ' +
          'AND NOT EXISTS(SELECT 1 FROM device_recovery_audit WHERE claim_id=?)'
      ).bind(auditId, recovery, user.id, old.provision_device_id, claim.provision_device_id,
        old.key_fingerprint, claim.key_fingerprint, t, claim.id,
        claim.id, t, user.id, recovery, claim.id)
    ]);
    if (!result.every(successChanges)) return json({ error: 'recovery_race_or_expired' }, 409);
    return json({ deviceId: recovery, credentialGeneration: old.credential_generation + 1, action: 'recovered' });
  }

  return null;
}
