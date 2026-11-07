import {
  verifyReleaseSignature,
  validateManifestShape,
  compareSemver,
  rolloutBucket,
  validSemver,
  releaseKeyAllowed,
} from '../../extensions/ai-runner-v4/lib/release-protocol.mjs';
import { verifyAiAgentBody, verifySessionToken, sanitizeEventPayload } from './ai-agent-protocol.mjs';
import { sha, UUID } from './monitor-security.mjs';
import { hubOnline } from './ai-websocket-api.mjs';

const HEALTH_SCHEMA = 1;
const MAX_HEALTH_BYTES = 8192;

function equalSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function authorizeReleaseAdmin(env, request) {
  const expected = env.MONITOR_RELEASE_ADMIN_KEY;
  if (!expected || expected.length < 32) return false;
  return equalSecret(request.headers.get('x-monitor-release-admin-key'), expected);
}

export function isMonitorAdminUser(_env, user) {
  // User-facing Release Admin access is granted only by the current D1 role.
  // CI uses the distinct MONITOR_RELEASE_ADMIN_KEY authorization path.
  return user?.role === 'admin';
}

async function trustedPublicJwk(env, signingKeyId, channel) {
  if (channel === 'stable' && /staging|test/i.test(signingKeyId)) return null;
  if (env.RELEASE_TRUSTED_PUBLIC_JWKS) {
    try {
      const parsed = JSON.parse(env.RELEASE_TRUSTED_PUBLIC_JWKS);
      const hit = (parsed.keys || []).find((k) => k.id === signingKeyId);
      if (releaseKeyAllowed(hit, channel, parsed.keys)) return hit.publicJwk;
      return null;
    } catch { return null; }
  }
  if (channel === 'staging' && signingKeyId === 'linsumi-staging-test-ed25519') {
    return {
      kty: 'OKP',
      crv: 'Ed25519',
      x: 'XYje2aZt7rznabwMjwHvKh1N0DYo0pbMkn8ZIE4X1NQ',
    };
  }
  return null;
}

async function audit(env, action, releaseId, actor, detail, t) {
  await env.DB.prepare(
    'INSERT INTO release_admin_audit(id,action,release_id,actor,detail_json,created_at) VALUES(?,?,?,?,?,?)',
  ).bind(crypto.randomUUID(), action, releaseId || null, actor, JSON.stringify(detail || {}), t).run();
}

async function verifyStoredRelease(env, manifest) {
  const shape = validateManifestShape(manifest);
  if (shape) return shape;
  const row = await env.DB.prepare('SELECT revoked_at FROM linsumi_releases WHERE id=?').bind(manifest.releaseId).first();
  if (!row) return 'unknown_release';
  if (row.revoked_at) return 'revoked_release';
  const jwk = await trustedPublicJwk(env, manifest.signingKeyId, manifest.channel);
  if (!jwk) return 'unknown_signing_key';
  const verified = await verifyReleaseSignature(manifest, jwk);
  return verified.ok ? null : verified.reason;
}

function rolloutEligible(manifest, rollout, deviceRow) {
  if (!rollout || rollout.paused) return false;
  if (deviceRow.pinned_hold) return false;
  const pilots = JSON.parse(rollout.pilot_device_ids_json || '[]');
  if (pilots.length && !pilots.includes(deviceRow.id)) return false;
  const percent = Number(rollout.rollout_percent) || 0;
  if (percent < 100 && rolloutBucket(deviceRow.provision_device_id) >= percent) return false;
  const policy = manifest.rolloutPolicy || {};
  if (policy.minimumVersion && compareSemver(deviceRow.current_version || '0.0.0', policy.minimumVersion) < 0) return false;
  return true;
}

// Use the same signed rollout policy for device notification and manual install.
async function chooseUpdateRelease(env,device,currentVersion,currentPackVersion,channel='stable',releaseId=null) {
  const stateRow=await env.DB.prepare('SELECT pinned_hold FROM pc_update_state WHERE device_id=?').bind(device.id).first();
  const deviceRow={id:device.id,provision_device_id:device.provision_device_id,current_version:currentVersion,pinned_hold:stateRow?.pinned_hold||0};
  const candidates=await env.DB.prepare(
    'SELECT r.*,ro.paused,ro.rollout_percent,ro.pilot_device_ids_json FROM linsumi_releases r JOIN linsumi_release_rollouts ro ON ro.release_id=r.id WHERE r.channel=? AND r.revoked_at IS NULL'+
    (releaseId?' AND r.id=?':'')+' ORDER BY r.published_at DESC'
  ).bind(...(releaseId?[channel,releaseId]:[channel])).all();
  const parsed=(candidates.results||[]).flatMap(row=>{
    try{const manifest=JSON.parse(row.manifest_json);return validateManifestShape(manifest)?[]:[{row,manifest}];}
    catch{return [];}
  }).sort((a,b)=>compareSemver(b.manifest.version,a.manifest.version)||
    compareSemver(b.manifest.packVersion||'0.0.0',a.manifest.packVersion||'0.0.0')||b.row.published_at-a.row.published_at);
  for(const {row,manifest:m} of parsed){
    const newer=m.updateType==='skills'
      ? compareSemver(currentVersion,m.version)===0&&compareSemver(currentPackVersion,m.packVersion)<0
      : compareSemver(currentVersion,m.version)<0;
    if(m.rolloutPolicy?.baseVersion&&m.rolloutPolicy.baseVersion!==currentVersion)continue;
    if(!newer||(m.packVersion&&compareSemver(currentPackVersion,m.packVersion)>0))continue;
    if(m.channel!==channel||compareSemver(currentVersion,m.minimumSupportedVersion)<0||!rolloutEligible(m,row,deviceRow))continue;
    if(await verifyStoredRelease(env,m))continue;
    return {row,manifest:m};
  }
  return null;
}
const activeJobSql="SELECT COUNT(*) AS n FROM ai_jobs WHERE device_id=? AND status IN ('queued','claimed','running','waiting_approval','verifying')";
async function getManualState(env,deviceId){
  return env.DB.prepare('SELECT * FROM pc_manual_update_requests WHERE device_id=?').bind(deviceId).first();
}
async function ownedUpdateDevice(env,user,deviceId){
  return env.DB.prepare('SELECT id,owner_user_id,provision_device_id FROM monitor_devices WHERE id=? AND owner_user_id=? AND disabled_at IS NULL')
    .bind(deviceId,user.id).first();
}
async function deviceUpdateView(env,device,t){
  const [stored,health,manual,busy] = await Promise.all([
    env.DB.prepare('SELECT current_version,update_status,target_version,last_error_code,state_json,updated_at FROM pc_update_state WHERE device_id=?').bind(device.id).first(),
    env.DB.prepare('SELECT current_version,reported_at FROM pc_health_reports WHERE device_id=? ORDER BY reported_at DESC LIMIT 1').bind(device.id).first(),
    getManualState(env,device.id),
    env.DB.prepare(activeJobSql).bind(device.id).first()
  ]);
  const currentVersion=stored?.current_version||health?.current_version;
  const latest=validSemver(currentVersion)
    ?await chooseUpdateRelease(env,device,currentVersion,'0.0.0','stable'):null;
  const online=env.AI_CONNECTION_HUB
    ? await hubOnline(env,device.id).catch(()=>false)
    : Boolean(health&&t-health.reported_at<300);
  const open=manual&&['approved','installing'].includes(manual.status)&&manual.expires_at>t;
  const requestedRelease=manual
    ? await env.DB.prepare('SELECT artifact_size FROM linsumi_releases WHERE id=?').bind(manual.release_id).first():null;
  let savedProgress={};
  try{savedProgress=JSON.parse(stored?.state_json||'{}')||{};}catch{}
  const bytes=Number(savedProgress.downloadBytes);
  const progressFresh=Boolean(manual&&stored?.updated_at>=manual.requested_at&&
    stored?.target_version===manual.target_version&&
    (!savedProgress.releaseId||savedProgress.releaseId===manual.release_id));
  const progressStatus=progressFresh?stored.update_status:null;
  // The manual request is already installing after authenticated Core acceptance.
  // Do not display "waiting for PC" while only progress telemetry is missing.
  const awaitingReport=!progressStatus||['available','checking','idle'].includes(progressStatus);
  // Do not leak stale progress from a prior release or attempt.
  const progress={
    stage:manual?.status==='completed'?'completed':
      manual?.status==='failed'?'failed':
      manual?.status==='approved'?'waiting_pc':
      manual?.status==='installing'&&manual.expires_at<=t?'failed':
      manual?.status==='installing'?(awaitingReport?'awaiting_report':progressStatus):'idle',
    downloadBytes:progressFresh&&Number.isFinite(bytes)&&bytes>=0?Math.floor(bytes):0,
    downloadTotalBytes:manual?Number(requestedRelease?.artifact_size||0):0,
    completedFiles:progressFresh&&Number.isSafeInteger(savedProgress.completedFiles)?savedProgress.completedFiles:null,
    totalFiles:progressFresh&&Number.isSafeInteger(savedProgress.totalFiles)?savedProgress.totalFiles:null,
    updatedAt:progressFresh?stored.updated_at:manual?.updated_at||null,
    errorCode:!open&&['approved','installing'].includes(manual?.status)?'UPDATE_APPROVAL_EXPIRED':
      manual?.last_error_code||((manual?.status==='failed'&&progressFresh)?stored?.last_error_code:null),
    errorStage:progressFresh&&typeof savedProgress.errorStage==='string'?savedProgress.errorStage:null,
    doctorRequiredMissing:progressFresh&&Array.isArray(savedProgress.doctorRequiredMissing)
      ?savedProgress.doctorRequiredMissing.filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(x)).slice(0,20):[],
  };

  return {
    currentVersion:currentVersion||null,
    latestVersion:latest?.manifest.version||null,
    latestReleaseId:latest?.manifest.releaseId||null,
    requestVersion:manual?.target_version||null,
    requestReleaseId:manual?.release_id||null,
    // Legacy aliases for old clients only; new OTA UI uses the disjoint fields.
    targetVersion:manual?.target_version||latest?.manifest.version||null,
    releaseId:manual?.release_id||latest?.manifest.releaseId||null,
    updateAvailable:Boolean(latest),
    activeJobs:Number(busy?.n||0),
    online:Boolean(online),
    updateStatus:open?manual.status:stored?.update_status||'idle',
    manualStatus:manual&&['approved','installing'].includes(manual.status)&&!open?'failed':manual?.status||null,
    lastErrorCode:manual&&['approved','installing'].includes(manual.status)&&!open?'UPDATE_APPROVAL_EXPIRED':manual?.last_error_code||null,
    progress
  };
}

async function readReleaseBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 65536) throw Error('too_large');
  return JSON.parse(text);
}

export async function routeReleaseRequest(ctx) {
  const { request, env, path, getSession, json, now } = ctx;
  const method = request.method;
  const t = now();

  if (path.startsWith('/api/admin/releases') || path === '/api/admin/pcs' || path.startsWith('/api/admin/pcs/')) {
    const user = await getSession(env, request);
    const adminKey = authorizeReleaseAdmin(env, request);
    const adminUser = user && isMonitorAdminUser(env, user);
    if (!adminKey && !adminUser) return json({ error: 'unauthorized' }, 401);

    if (path === '/api/admin/releases' && method === 'GET') {
      const rows = await env.DB.prepare(
        'SELECT r.id,r.version,r.channel,r.platform,r.architecture,r.published_at,r.update_type,r.revoked_at,ro.paused,ro.rollout_percent FROM linsumi_releases r LEFT JOIN linsumi_release_rollouts ro ON ro.release_id=r.id ORDER BY r.published_at DESC LIMIT 50',
      ).all();
      // CI must not publish base-specific patches until the production Worker
      // understands exact-base routing (older Workers could offer a wrong delta).
      return json({ releases: rows.results || [] },200,{'x-linsumi-delta-protocol':'signed-base-manual-v1'});
    }

    if (path === '/api/admin/releases/publish' && method === 'POST') {
      if (!adminKey) return json({ error: 'admin_key_required' }, 403);
      let body;
      try { body = await readReleaseBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
      const manifest = body?.manifest;
      const shape = validateManifestShape(manifest);
      if (shape) return json({ error: shape }, 400);
      const jwk = await trustedPublicJwk(env, manifest.signingKeyId, manifest.channel);
      if (!jwk) return json({ error: 'unknown_signing_key' }, 400);
      const verified = await verifyReleaseSignature(manifest, jwk);
      if (!verified.ok) return json({ error: verified.reason }, 400);

      const existing = await env.DB.prepare('SELECT id,manifest_json,revoked_at FROM linsumi_releases WHERE id=?').bind(manifest.releaseId).first();
      if (existing?.revoked_at) return json({ error: 'revoked_release' }, 409);
      if (existing) return existing.manifest_json === JSON.stringify(manifest) ? json({ ok: true, releaseId: manifest.releaseId }) : json({ error: 'release_id_reuse' }, 409);

      await env.DB.prepare(
        'INSERT INTO linsumi_releases(id,version,channel,platform,architecture,published_at,minimum_supported_version,artifact_url,artifact_size,sha256,signature,signing_key_id,update_type,manifest_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET manifest_json=excluded.manifest_json, artifact_url=excluded.artifact_url, artifact_size=excluded.artifact_size, sha256=excluded.sha256, signature=excluded.signature',
      ).bind(
        manifest.releaseId,
        manifest.version,
        manifest.channel,
        manifest.platform,
        manifest.architecture,
        manifest.publishedAt,
        manifest.minimumSupportedVersion || null,
        manifest.artifactUrl,
        manifest.artifactSize,
        manifest.sha256,
        manifest.signature,
        manifest.signingKeyId,
        manifest.updateType,
        JSON.stringify(manifest),
        t,
      ).run();

      const rollout = manifest.rolloutPolicy || {};
      await env.DB.prepare(
        'INSERT INTO linsumi_release_rollouts(release_id,channel,paused,rollout_percent,pilot_device_ids_json,failure_threshold,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(release_id) DO UPDATE SET paused=excluded.paused, rollout_percent=excluded.rollout_percent, pilot_device_ids_json=excluded.pilot_device_ids_json, updated_at=excluded.updated_at',
      ).bind(
        manifest.releaseId,
        manifest.channel,
        rollout.paused ? 1 : 0,
        Number(rollout.percent ?? 100),
        JSON.stringify(rollout.pilotDeviceIds || []),
        Number(rollout.failureThreshold ?? 10),
        t,
      ).run();

      await audit(env, 'publish', manifest.releaseId, adminKey ? 'release_admin_key' : user.username, { version: manifest.version }, t);
      return json({ ok: true, releaseId: manifest.releaseId }, 201);
    }

    const pauseMatch = path.match(/^\/api\/admin\/releases\/([0-9a-f-]{36})\/pause$/);
    if (pauseMatch && method === 'POST') {
      if (!adminKey) return json({ error: 'admin_key_required' }, 403);
      let body = {};
      try { body = await readReleaseBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
      const release = await env.DB.prepare('SELECT id,revoked_at FROM linsumi_releases WHERE id=?').bind(pauseMatch[1]).first();
      if (!release) return json({ error: 'release_not_found' }, 404);
      if (release.revoked_at) return json({ error: 'revoked_release' }, 409);
      await env.DB.prepare('UPDATE linsumi_release_rollouts SET paused=?, updated_at=? WHERE release_id=?').bind(body.paused === false ? 0 : 1, t, pauseMatch[1]).run();
      await audit(env, 'pause', pauseMatch[1], 'release_admin_key', { paused: body.paused !== false }, t);
      return json({ ok: true });
    }

    const revokeMatch = path.match(/^\/api\/admin\/releases\/([0-9a-f-]{36})\/revoke$/);
    if (revokeMatch && method === 'POST') {
      if (!adminKey) return json({ error: 'admin_key_required' }, 403);
      if (!await env.DB.prepare('SELECT id FROM linsumi_releases WHERE id=?').bind(revokeMatch[1]).first()) return json({ error: 'release_not_found' }, 404);
      await env.DB.prepare('UPDATE linsumi_releases SET revoked_at=? WHERE id=?').bind(t, revokeMatch[1]).run();
      await audit(env, 'revoke', revokeMatch[1], 'release_admin_key', {}, t);
      return json({ ok: true });
    }

    const rolloutMatch = path.match(/^\/api\/admin\/releases\/([0-9a-f-]{36})\/rollout$/);
    if (rolloutMatch && method === 'POST') {
      if (!adminKey) return json({ error: 'admin_key_required' }, 403);
      let body;
      try { body = await readReleaseBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
      if (!Number.isInteger(body.percent) || body.percent < 0 || body.percent > 100 || !Array.isArray(body.pilotDeviceIds) || body.pilotDeviceIds.some(id => !UUID.test(id))) return json({ error: 'invalid_rollout' }, 400);
      const release = await env.DB.prepare('SELECT id,revoked_at FROM linsumi_releases WHERE id=?').bind(rolloutMatch[1]).first();
      if (!release) return json({ error: 'release_not_found' }, 404);
      if (release.revoked_at) return json({ error: 'revoked_release' }, 409);
      await env.DB.prepare('UPDATE linsumi_release_rollouts SET rollout_percent=?,pilot_device_ids_json=?,updated_at=? WHERE release_id=?').bind(body.percent, JSON.stringify(body.pilotDeviceIds), t, rolloutMatch[1]).run();
      await audit(env, 'rollout', rolloutMatch[1], 'release_admin_key', body, t);
      return json({ ok: true });
    }

    const adminPcs = path === '/api/admin/pcs' && method === 'GET';
    if (adminPcs) {
      const rows = await env.DB.prepare(
        'SELECT d.id,d.display_name,d.provision_device_id,(SELECT username FROM users WHERE id=d.owner_user_id) AS owner,p.update_status,p.current_version,p.target_version,p.last_success_at,p.last_failure_at,p.last_error_code,(SELECT reported_at FROM pc_health_reports WHERE device_id=d.id ORDER BY reported_at DESC,rowid DESC LIMIT 1) AS last_health_at,(SELECT doctor_ok FROM pc_health_reports WHERE device_id=d.id ORDER BY reported_at DESC,rowid DESC LIMIT 1) AS doctor_ok FROM monitor_devices d LEFT JOIN pc_update_state p ON p.device_id=d.id ORDER BY d.created_at DESC LIMIT 200',
      ).all();
      return json({ devices: rows.results || [] });
    }
    const pcDetail = path.match(/^\/api\/admin\/pcs\/([0-9a-f-]{36})$/);
    if (pcDetail && method === 'GET') {
      const device = await env.DB.prepare('SELECT id,display_name,owner_user_id,provision_device_id FROM monitor_devices WHERE id=?').bind(pcDetail[1]).first();
      if (!device) return json({ error: 'device_not_found' }, 404);
      const state = await env.DB.prepare('SELECT * FROM pc_update_state WHERE device_id=?').bind(device.id).first();
      const history = await env.DB.prepare('SELECT reported_at,payload_json,current_version,update_status,doctor_ok FROM pc_health_reports WHERE device_id=? ORDER BY reported_at DESC,rowid DESC LIMIT 20').bind(device.id).all();
      return json({ device, updateState: state, healthHistory: (history.results || []).map(r => ({ ...r, report: JSON.parse(r.payload_json), payload_json: undefined })) });
    }
  }

  // Every owner may view and request updates for their own PC; admin privileges
  // are deliberately not required for the owner's explicit consent.
  const userUpdate=path.match(/^\/api\/devices\/([0-9a-f-]{36})\/update$/);
  if(userUpdate&&(method==='GET'||method==='POST')){
    const user=await getSession(env,request);
    if(!user)return json({error:'unauthorized'},401);
    const device=await ownedUpdateDevice(env,user,userUpdate[1]);
    if(!device)return json({error:'device_not_owned'},403);
    if(method==='GET')return json(await deviceUpdateView(env,device,t));
    let body;
    try{body=await readReleaseBody(request);}catch{return json({error:'invalid_json'},400);}
    if(!UUID.test(body?.releaseId))return json({error:'release_id_required'},400);
    const current=await deviceUpdateView(env,device,t);
    if(!current.online)return json({error:'pc_offline'},409);
    if(!current.updateAvailable)return json({error:'update_not_available'},409);
    if(current.activeJobs)return json({error:'pc_jobs_active'},409);
    // Approval is bound to the exact release seen by the user. Publishing a
    // newer one between page load and confirmation requires a new click.
    if(body.releaseId!==current.latestReleaseId)return json({error:'update_release_changed'},409);
    const release=await env.DB.prepare('SELECT id FROM linsumi_releases WHERE id=? AND revoked_at IS NULL').bind(current.latestReleaseId).first();
    if(!release)return json({error:'update_not_available'},409);
    const expires=t+15*60;
    try{
      const saved=await env.DB.prepare(
        `INSERT INTO pc_manual_update_requests(device_id,release_id,current_version,target_version,status,requested_by,requested_at,expires_at,updated_at)
         VALUES(?,?,?,?,'approved',?,?,?,?)
         ON CONFLICT(device_id) DO UPDATE SET release_id=excluded.release_id,current_version=excluded.current_version,
         target_version=excluded.target_version,status='approved',requested_by=excluded.requested_by,
         requested_at=excluded.requested_at,expires_at=excluded.expires_at,
         started_at=NULL,finished_at=NULL,last_error_code=NULL,updated_at=excluded.updated_at
         WHERE pc_manual_update_requests.status IN ('completed','failed','cancelled')
            OR pc_manual_update_requests.expires_at<=?`
      ).bind(device.id,current.latestReleaseId,current.currentVersion,current.latestVersion,user.id,t,expires,t,t).run();
      if(!(saved.meta?.changes))return json({error:'pc_update_in_progress'},409);
    }catch(error){
      if(String(error).includes('PC_JOBS_ACTIVE'))return json({error:'pc_jobs_active'},409);
      throw error;
    }
    return json({ok:true,status:'approved',targetVersion:current.latestVersion,releaseId:current.latestReleaseId});
  }

  if (path === '/api/ai/agent/update/check' && method === 'POST') {
    let body;
    try { body = await readReleaseBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
    const verified = await verifyAiAgentBody(env, body, 'update-check', t);
    if (!verified) return json({ error: 'invalid_device_proof' }, 403);
    const session = await verifySessionToken(env, body, t);
    if (!session) return json({ error: 'invalid_session' }, 401);

    const channel = typeof body.channel === 'string' ? body.channel : 'stable';
    const currentVersion = typeof body.currentVersion === 'string' ? body.currentVersion : '0.0.0';
    const currentPackVersion = body.currentPackVersion || '0.0.0';
    if (!['stable', 'staging'].includes(channel) || !validSemver(currentVersion) || !validSemver(currentPackVersion)) return json({ error: 'invalid_update_request' }, 400);
    const manual=await getManualState(env,verified.device.id);
    // Signed Core state after restart is authoritative for installed version.
    // A newer release must not supersede the manual approval in progress.
    if(manual?.status==='installing'&&currentVersion===manual.target_version){
      await env.DB.prepare(
        "UPDATE pc_manual_update_requests SET status='completed',finished_at=?,last_error_code=NULL,updated_at=? WHERE device_id=? AND release_id=? AND status='installing'"
      ).bind(t,t,verified.device.id,manual.release_id).run();
    }
    // A version check is not progress telemetry; preserve the last genuine
    // updater stage, target release and state_json for the active attempt.
    await env.DB.prepare(
      "INSERT INTO pc_update_state(device_id,provision_device_id,update_status,current_version,last_check_at,updated_at) VALUES(?,?,'idle',?,?,?) ON CONFLICT(device_id) DO UPDATE SET current_version=excluded.current_version,last_check_at=excluded.last_check_at"
    ).bind(verified.device.id,verified.device.provision_device_id,currentVersion,t,t).run();
    const active=manual&&['approved','installing'].includes(manual.status)&&manual.expires_at>t&&
      manual.current_version===currentVersion;
    if(!active)return json({updateAvailable:false});
    // Resolve ONLY the pinned, signed release. A newer eligible release is
    // never returned to the Core without a separate owner approval.
    const selected=await chooseUpdateRelease(env,verified.device,currentVersion,currentPackVersion,channel,manual.release_id);
    const release=selected?.row||null,manifest=selected?.manifest||null;
    if(!release||manual.target_version!==manifest.version)return json({updateAvailable:false});
    const consumed=await env.DB.prepare(
      "UPDATE pc_manual_update_requests SET status='installing',started_at=COALESCE(started_at,?),expires_at=?,updated_at=? WHERE device_id=? AND release_id=? AND current_version=? AND status IN ('approved','installing') AND expires_at>?"
    ).bind(t,t+3600,t,verified.device.id,manifest.releaseId,currentVersion,t).run();
    if(!(consumed.meta?.changes))return json({updateAvailable:false});
    const { signature, ...publicManifest } = manifest;
    return json({ updateAvailable: true, manifest: { ...publicManifest, signature } });
  }

  if(path==='/api/ai/agent/update/outcome'&&method==='POST'){
    let body;
    try{body=await readReleaseBody(request)}catch{return json({error:'invalid_json'},400)}
    if(!/^[a-f0-9]{64}$/.test(body?.payloadHash||''))return json({error:'invalid_device_proof'},403);
    const verified=await verifyAiAgentBody(env,body,'update-outcome',t);
    if(!verified)return json({error:'invalid_device_proof'},403);
    const session=await verifySessionToken(env,body,t);
    if(!session||session.device_id!==verified.device.id)return json({error:'invalid_session'},401);
    if(!UUID.test(body.releaseId)||!['completed','failed'].includes(body.status)||
      !validSemver(body.currentVersion)||body.lastErrorCode!==null&&body.lastErrorCode!==undefined&&
        (typeof body.lastErrorCode!=='string'||body.lastErrorCode.length>120))
      return json({error:'invalid_update_outcome'},400);
    const manual=await getManualState(env,verified.device.id);
    if(!manual||manual.release_id!==body.releaseId)return json({error:'update_not_pending'},409);
    if(body.status==='completed'&&body.currentVersion!==manual.target_version)
      return json({error:'update_version_mismatch'},409);
    // Retry-safe terminal reconciliation, fenced by exact release_id.
    if(manual.status===body.status)return json({ok:true,alreadyReported:true});
    if(manual.status!=='installing')return json({error:'update_not_pending'},409);
    const completed=body.status==='completed';
    await env.DB.prepare(
      "UPDATE pc_manual_update_requests SET status=?,finished_at=?,last_error_code=?,updated_at=? WHERE device_id=? AND release_id=? AND status='installing'"
    ).bind(body.status,t,completed?null:(body.lastErrorCode||'UPDATE_FAILED'),t,verified.device.id,body.releaseId).run();
    // Core is authenticated and reports the installed version after restart
    // (or the retained version after rollback). Keep the UI and next approval
    // aligned with that signed terminal outcome instead of stale health rows.
    await env.DB.prepare(
      "INSERT INTO pc_update_state(device_id,provision_device_id,update_status,current_version,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET current_version=excluded.current_version,update_status=excluded.update_status,updated_at=excluded.updated_at"
    ).bind(verified.device.id,verified.device.provision_device_id,body.status,body.currentVersion,t).run();
    return json({ok:true});
  }

  if (path === '/api/ai/agent/health' && method === 'POST') {
    let body;
    try { body = await readReleaseBody(request); } catch { return json({ error: 'invalid_json' }, 400); }
    const verified = await verifyAiAgentBody(env, body, 'health', t);
    if (!verified) return json({ error: 'invalid_device_proof' }, 403);
    const session = await verifySessionToken(env, body, t);
    if (!session) return json({ error: 'invalid_session' }, 401);

    const report = body.report;
    if (!report || report.schemaVersion !== HEALTH_SCHEMA) return json({ error: 'invalid_health_schema' }, 400);
    if (new TextEncoder().encode(JSON.stringify(report)).length > MAX_HEALTH_BYTES) return json({ error: 'health_too_large' }, 413);
    if (![true, false, null].includes(report.doctorOk) || (report.healthStatus && !['healthy', 'degraded', 'failed', 'unknown'].includes(report.healthStatus)) || (report.currentVersion && !validSemver(report.currentVersion))) return json({ error: 'invalid_health_report' }, 400);
    if (report.healthStatus === 'healthy' && (report.doctorOk !== true || report.supervisorHealthy !== true)) return json({ error: 'inconsistent_health_report' }, 400);
    const raw = JSON.stringify(sanitizeEventPayload(report, MAX_HEALTH_BYTES));

    const reportId = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO pc_health_reports(id,device_id,owner_user_id,schema_version,reported_at,payload_json,current_version,update_status,doctor_ok,online) VALUES(?,?,?,?,?,?,?,?,?,1)',
    ).bind(
      reportId,
      verified.device.id,
      verified.device.owner_user_id,
      HEALTH_SCHEMA,
      t,
      raw,
      report.currentVersion || null,
      report.updateStatus || 'idle',
      report.doctorOk === true ? 1 : report.doctorOk === false ? 0 : null,
    ).run();

    // Release the Cloud job gate on a confirmed terminal updater report.
    // A routine Agent health report cannot clear an approved update.
    // Only the restarted Core's authenticated update-check may confirm success.
    // Agent health could observe the new version file BEFORE the service restarts.
    if(['rolled_back','needs_attention'].includes(report.updateStatus)){
      const status='failed';
      // Ignore a stale health report from a previous update; do not unlock
      // a newer approved release merely because an Agent reconnects.
      const row=await getManualState(env,verified.device.id);
      if(row?.status==='installing'&&(
        report.targetVersion===row.target_version)){
        await env.DB.prepare(
          "UPDATE pc_manual_update_requests SET status=?,finished_at=?,last_error_code=?,updated_at=? WHERE device_id=? AND status='installing' AND release_id=?"
        ).bind(status,t,status==='failed'?report.lastErrorCode||report.updateStatus:null,t,verified.device.id,row.release_id).run();
      }
    }
    if (report.updateStatus) {
      await env.DB.prepare(
        'INSERT INTO pc_update_state(device_id,provision_device_id,update_status,current_version,target_version,last_success_at,last_failure_at,last_error_code,state_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(device_id) DO UPDATE SET update_status=excluded.update_status, current_version=COALESCE(excluded.current_version,pc_update_state.current_version), target_version=excluded.target_version, last_success_at=COALESCE(excluded.last_success_at,pc_update_state.last_success_at), last_failure_at=COALESCE(excluded.last_failure_at,pc_update_state.last_failure_at), last_error_code=excluded.last_error_code, state_json=excluded.state_json, updated_at=excluded.updated_at',
      ).bind(
        verified.device.id,
        verified.device.provision_device_id,
        report.updateStatus,
        report.currentVersion || null,
        report.targetVersion || null,
        report.lastSuccessAt || null,
        report.lastFailureAt || null,
        report.lastErrorCode || null,
        JSON.stringify({
          ...(report.updateState && typeof report.updateState==='object' && !Array.isArray(report.updateState)?report.updateState:{}),
          doctorRequiredMissing:Array.isArray(report.doctorRequiredMissing)
            ?report.doctorRequiredMissing.filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,80}$/.test(x)).slice(0,20):[],
        }),
        t,
      ).run();
    }

    return json({ ok: true, reportId });
  }

  const deviceStatus = path.match(/^\/api\/devices\/([0-9a-f-]{36})\/status$/);
  if (deviceStatus && method === 'GET') {
    const user = await getSession(env, request);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const device = await env.DB.prepare(
      'SELECT id,display_name FROM monitor_devices WHERE id=? AND owner_user_id=? AND disabled_at IS NULL',
    ).bind(deviceStatus[1], user.id).first();
    if (!device) return json({ error: 'device_not_found' }, 404);
    const health = await env.DB.prepare(
      'SELECT reported_at,update_status,current_version,doctor_ok,payload_json FROM pc_health_reports WHERE device_id=? ORDER BY reported_at DESC,rowid DESC LIMIT 1',
    ).bind(device.id).first();
    const stale = !health || t - health.reported_at > 300;
    let userStatus = 'offline';
    let healthStatus = 'offline';
    if (health && !stale) {
      const payload = JSON.parse(health.payload_json);
      healthStatus = payload.supervisorHealthy === false || health.update_status === 'needs_attention' ? 'failed' : payload.healthStatus === 'degraded' ? 'degraded' : health.doctor_ok === 0 ? 'failed' : health.doctor_ok === 1 && payload.healthStatus === 'healthy' && payload.supervisorHealthy === true ? 'healthy' : 'unknown';
      if (['available', 'downloading', 'verified', 'applying', 'health_check', 'rolling_back', 'waiting_for_idle'].includes(health.update_status)) userStatus = 'updating';
      else userStatus = { failed: 'error', degraded: 'degraded', healthy: 'ready', unknown: 'unknown' }[healthStatus];
    }
    return json({
      deviceId: device.id,
      displayName: device.display_name,
      userStatus,
      healthStatus,
      lastSeenAt: health?.reported_at || null,
      currentVersion: health?.current_version || null,
    });
  }

  return null;
}
