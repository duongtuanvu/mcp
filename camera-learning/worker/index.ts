import { isStudyBankKey, publicStudyBank, readStudyConfig } from './question-banks';
/// <reference types="@cloudflare/workers-types" />
import { fermatCatalog } from "./fermat-catalog";
import { lookupPayload, requestLookup, parseFermatRecords, FermatUpstreamError } from "../src/fermat-client.mjs";
import { classroomApi } from "./classrooms";
import { productApi } from "./product";
import { adminRoute, isAdminPath } from "./admin";
import { publicAdsConfig, adsTxt } from "./ads";
interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AUTH_PEPPER: string;
  FERMAT_LOOKUP_ENABLED?: string;
  ACCESS_ADMIN_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_ADMIN_AUD?: string;
}
type User = {
  id: string;
  email: string;
  password_salt: string;
  password_hash: string;
  recovery_salt: string;
  recovery_hash: string;
};
type Profile = {
  id: string;
  user_id: string;
  name: string;
  grade: number;
  difficulty: string;
  subject: number;
  created_at: number;
};

class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

const MODES = ['arena', 'builder', 'dance', 'driving', 'football', 'market', 'cooking', 'farm', 'detective', 'space'];
const PROFILE_COLUMNS =
  'id,name,grade,difficulty,subject,gender,avatar,daily_limit_min AS dailyLimitMin,break_every_min AS breakEveryMin,auto_level AS autoLevel,created_at';
const DIFFICULTIES = ['medium', 'hard', 'very-hard'];
const DAY_MS = 86400000;

const encoder = new TextEncoder();
const now = () => Date.now();
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const bytesFromHex = (v: string) => new Uint8Array((v.match(/../g) || []).map((x) => parseInt(x, 16)));
const randomHex = (len: number) => hex(crypto.getRandomValues(new Uint8Array(len)));

async function sha256(v: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(v))));
}

async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const result = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: bytesFromHex(salt), iterations: 240000, hash: 'SHA-256' },
    key,
    256
  );
  return hex(new Uint8Array(result));
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function validPassword(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    s.length >= 10 &&
    s.length <= 128 &&
    /[A-Z]/.test(s) &&
    /[a-z]/.test(s) &&
    /\d/.test(s) &&
    /[^A-Za-z0-9]/.test(s)
  );
}

function validEmail(s: unknown) {
  return typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

const json = (v: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(v), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });

async function readBody(request: Request, limit = 12_000) {
  if (Number(request.headers.get('content-length') || 0) > limit)
    throw new HttpError(413, 'Dữ liệu quá lớn');
  const raw = await request.text();
  if (encoder.encode(raw).length > limit) throw new HttpError(413, 'Dữ liệu quá lớn');
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'JSON không hợp lệ');
  }
  if (!obj || Array.isArray(obj) || typeof obj !== 'object')
    throw new HttpError(400, 'Dữ liệu không hợp lệ');
  return obj as Record<string, unknown>;
}

function mutationSafe(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, 'Origin không hợp lệ');
  if (req.headers.get('sec-fetch-site') === 'cross-site')
    throw new HttpError(403, 'Yêu cầu không hợp lệ');
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    throw new HttpError(415, 'Cần gửi application/json');
}

function cookieToken(req: Request) {
  return (
    req.headers
      .get('cookie')
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('mm_session='))
      ?.slice('mm_session='.length) || ''
  );
}

function sessionCookie(req: Request, token: string, maxAge: number) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return 'mm_session=' + token + '; Path=/; HttpOnly; SameSite=Lax' + secure + '; Max-Age=' + maxAge;
}

async function currentUser(req: Request, env: Env): Promise<User> {
  const token = cookieToken(req);
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(401, 'Vui lòng đăng nhập');
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    'SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?'
  )
    .bind(hash, now())
    .first<User>();
  if (!row) throw new HttpError(401, 'Phiên đăng nhập đã hết hạn');
  return row;
}

async function rateLimit(req: Request, env: Env, purpose: string, max: number, windowMs: number) {
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  const key = await sha256(env.AUTH_PEPPER + '|' + purpose + '|' + ip);
  const t = now();
  const row = await env.DB.prepare('SELECT attempts,reset_at FROM auth_limits WHERE key=?')
    .bind(key)
    .first<{ attempts: number; reset_at: number }>();
  if (row && row.reset_at > t && row.attempts >= max)
    throw new HttpError(429, 'Quá nhiều yêu cầu, hãy thử lại sau');
  if (!row || row.reset_at <= t) {
    await env.DB.prepare(
      'INSERT INTO auth_limits(key,attempts,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=1,reset_at=excluded.reset_at'
    )
      .bind(key, t + windowMs)
      .run();
  } else {
    await env.DB.prepare('UPDATE auth_limits SET attempts=attempts+1 WHERE key=?').bind(key).run();
  }
}

/** Expired sessions and rate-limit rows are never read again; sweep them when someone signs in. */
async function sweepExpired(env: Env) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(t),
    env.DB.prepare('DELETE FROM auth_limits WHERE reset_at<=?').bind(t),
  ]);
}

async function issueSession(req: Request, env: Env, userId: string) {
  const token = randomHex(32),
    t = now();
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)')
    .bind(await sha256(token), userId, t, t + 14 * DAY_MS)
    .run();
  return sessionCookie(req, token, 14 * 86400);
}

async function profileOf(env: Env, userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, 'Hồ sơ không hợp lệ');
  const row = await env.DB.prepare('SELECT * FROM profiles WHERE id=? AND user_id=?')
    .bind(id, userId)
    .first<Profile>();
  if (!row) throw new HttpError(404, 'Không tìm thấy hồ sơ');
  return row;
}

function intIn(value: unknown, min: number, max: number, fallback: number) {
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, 'Giá trị không hợp lệ');
  return n;
}

function profileInput(v: Record<string, unknown>) {
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const grade = Number(v.grade),
    difficulty = v.difficulty,
    subject = Number(v.subject);
  if (
    name.length < 1 ||
    name.length > 40 ||
    !Number.isInteger(grade) ||
    grade < 1 ||
    grade > 5 ||
    !['medium', 'hard', 'very-hard'].includes(String(difficulty)) ||
    !Number.isInteger(subject) ||
    subject < 0 ||
    subject > 3
  )
    throw new HttpError(400, 'Tên, lớp hoặc độ khó không hợp lệ');
  // Older clients do not send the fields below; fall back to the column defaults.
  const gender = v.gender === undefined ? 'boy' : String(v.gender);
  if (!['boy', 'girl'].includes(gender)) throw new HttpError(400, 'Giới tính không hợp lệ');
  return {
    name,
    grade,
    difficulty: String(difficulty),
    subject,
    gender,
    avatar: intIn(v.avatar, -1, 31, -1),
    dailyLimitMin: intIn(v.dailyLimitMin, 0, 240, 0),
    breakEveryMin: intIn(v.breakEveryMin, 0, 120, 15),
    autoLevel: v.autoLevel === undefined || v.autoLevel ? 1 : 0,
  };
}

/** Client time-zone offset in minutes east of UTC (Vietnam = 420). Used only to bucket days. */
function tzOffsetMs(url: URL) {
  const n = Number(url.searchParams.get('tz') ?? 420);
  return (Number.isFinite(n) ? Math.max(-720, Math.min(840, Math.trunc(n))) : 420) * 60000;
}

function startOfLocalDay(t: number, offsetMs: number) {
  return Math.floor((t + offsetMs) / DAY_MS) * DAY_MS - offsetMs;
}

async function api(req: Request, env: Env) {
  const url = new URL(req.url);
  const path = url.pathname,
    method = req.method.toUpperCase();
  if (method === 'GET' && path === '/api/health') return json({ ok: true, service: 'monster-math' });
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new HttpError(405, 'Method không hỗ trợ');
  if (['POST', 'PUT', 'DELETE'].includes(method)) mutationSafe(req);

  if (method === 'POST' && path === '/api/auth/register') {
    await rateLimit(req, env, 'register', 5, 3600000);
    const d = await readBody(req);
    const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
    if (!validEmail(email) || !validPassword(d.password))
      throw new HttpError(
        400,
        'Email không hợp lệ hoặc mật khẩu thiếu chữ hoa, thường, số, ký tự đặc biệt (tối thiểu 10 ký tự)'
      );
    if (await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first())
      throw new HttpError(409, 'Email đã được đăng ký');
    const id = crypto.randomUUID(),
      salt = randomHex(16),
      recoverySalt = randomHex(16),
      recoveryCode = randomHex(16).toUpperCase(),
      t = now();
    const hash = await passwordHash(d.password, salt),
      recoveryHash = await passwordHash(recoveryCode, recoverySalt);
    try {
      await env.DB.prepare(
        'INSERT INTO users(id,email,password_salt,password_hash,recovery_salt,recovery_hash,created_at,password_updated_at) VALUES(?,?,?,?,?,?,?,?)'
      )
        .bind(id, email, salt, hash, recoverySalt, recoveryHash, t, t)
        .run();
    } catch {
      throw new HttpError(409, 'Email đã được đăng ký');
    }
    const cookie = await issueSession(req, env, id);
    return json({ user: { id, email }, recoveryCode }, 201, { 'Set-Cookie': cookie });
  }

  if (method === 'POST' && path === '/api/auth/login') {
    await rateLimit(req, env, 'login', 12, 900000);
    const d = await readBody(req),
      email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
    const password = typeof d.password === 'string' ? d.password : '';
    const row = validEmail(email)
      ? await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first<User>()
      : null;
    if (!row || !same(await passwordHash(password, row.password_salt), row.password_hash))
      throw new HttpError(401, 'Email hoặc mật khẩu không chính xác');
    await sweepExpired(env);
    const cookie = await issueSession(req, env, row.id);
    return json({ user: { id: row.id, email: row.email } }, 200, { 'Set-Cookie': cookie });
  }

  if (method === 'POST' && path === '/api/auth/recover') {
    await rateLimit(req, env, 'recover', 6, 3600000);
    const d = await readBody(req),
      email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
    const code = typeof d.recoveryCode === 'string' ? d.recoveryCode.trim().toUpperCase() : '';
    if (!validEmail(email) || !/^[0-9A-F]{32}$/.test(code) || !validPassword(d.newPassword))
      throw new HttpError(400, 'Thông tin khôi phục không hợp lệ');
    const row = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first<User>();
    if (!row || !same(await passwordHash(code, row.recovery_salt), row.recovery_hash))
      throw new HttpError(401, 'Email hoặc mã khôi phục không chính xác');
    const salt = randomHex(16),
      recoverSalt = randomHex(16),
      nextCode = randomHex(16).toUpperCase();
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE users SET password_salt=?,password_hash=?,recovery_salt=?,recovery_hash=?,password_updated_at=? WHERE id=?'
      ).bind(
        salt,
        await passwordHash(d.newPassword, salt),
        recoverSalt,
        await passwordHash(nextCode, recoverSalt),
        now(),
        row.id
      ),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.id),
    ]);
    return json({ ok: true, recoveryCode: nextCode });
  }

  if (method === 'POST' && path === '/api/contact') {
    const d = await readBody(req, 12000);
    const topic = typeof d.topic === 'string' ? d.topic : '';
    const email = typeof d.email === 'string' ? d.email.trim() : '';
    const message = typeof d.message === 'string' ? d.message.trim() : '';
    if (d.consent !== true || d.website !== '' ||
      !['feedback', 'camera', 'game', 'account', 'other'].includes(topic) ||
      (email !== '' && !validEmail(email)) ||
      message.length < 10 || message.length > 2000)
      throw new HttpError(400, 'Thông tin liên hệ không hợp lệ');
    await rateLimit(req, env, 'contact', 4, 3600000);
    const id = crypto.randomUUID(), t = now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM contact_messages WHERE created_at < ?').bind(t - 90 * DAY_MS),
      env.DB.prepare('INSERT INTO contact_messages(id,email,topic,message,created_at) VALUES(?,?,?,?,?)')
        .bind(id, email || null, topic, message, t),
    ]);
    return json({ ok: true, id }, 201);
  }

  const user = await currentUser(req, env);
  if (path.startsWith("/api/product/")) return productApi(req, env, user.id, { readBody, json, fail: (status, message) => { throw new HttpError(status, message); }, rateLimit: (purpose, max, ms) => rateLimit(req, env, purpose, max, ms) });
  if (path === "/api/classrooms" || path.startsWith("/api/classrooms/")) return classroomApi(req, env, user.id, { readBody, json, fail: (status, message) => { throw new HttpError(status, message); }, rateLimit: (purpose, max, ms) => rateLimit(req, env, purpose, max, ms) });

  if (method === 'GET' && path === '/api/me') return json({ user: { id: user.id, email: user.email } });

  if (method === 'POST' && path === '/api/auth/logout') {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?')
      .bind(await sha256(cookieToken(req)))
      .run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  if (method === 'POST' && path === '/api/auth/change-password') {
    await rateLimit(req, env, 'password', 8, 3600000);
    const d = await readBody(req);
    if (!validPassword(d.newPassword))
      throw new HttpError(
        400,
        'Mật khẩu mới phải có ít nhất 10 ký tự, chữ hoa, thường, số và ký tự đặc biệt'
      );
    if (
      typeof d.currentPassword !== 'string' ||
      !same(await passwordHash(d.currentPassword, user.password_salt), user.password_hash)
    )
      throw new HttpError(401, 'Mật khẩu hiện tại không đúng');
    const salt = randomHex(16);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_salt=?,password_hash=?,password_updated_at=? WHERE id=?').bind(
        salt,
        await passwordHash(d.newPassword, salt),
        now(),
        user.id
      ),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': await issueSession(req, env, user.id) });
  }

  // Parents can erase the account and every child's data (profiles, results and state cascade).
  if (method === 'POST' && path === '/api/auth/delete-account') {
    await rateLimit(req, env, 'password', 8, 3600000);
    const d = await readBody(req);
    if (
      typeof d.password !== 'string' ||
      !same(await passwordHash(d.password, user.password_salt), user.password_hash)
    )
      throw new HttpError(401, 'Mật khẩu không đúng');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM profile_state WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM play_results WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM profiles WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
      env.DB.prepare('DELETE FROM users WHERE id=?').bind(user.id),
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  if (method === 'GET' && path === '/api/profiles') {
    const { results } = await env.DB.prepare(
      'SELECT ' + PROFILE_COLUMNS + ' FROM profiles WHERE user_id=? ORDER BY created_at DESC'
    )
      .bind(user.id)
      .all();
    return json({ profiles: results });
  }

  if (method === 'POST' && path === '/api/profiles') {
    const f = profileInput(await readBody(req)),
      id = crypto.randomUUID();
    const count = await env.DB.prepare('SELECT count(*) AS n FROM profiles WHERE user_id=?')
      .bind(user.id)
      .first<{ n: number }>();
    if ((count?.n || 0) >= 8) throw new HttpError(409, 'Tối đa 8 hồ sơ học sinh');
    await env.DB.prepare(
      'INSERT INTO profiles(id,user_id,name,grade,difficulty,subject,gender,avatar,daily_limit_min,break_every_min,auto_level,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(
        id,
        user.id,
        f.name,
        f.grade,
        f.difficulty,
        f.subject,
        f.gender,
        f.avatar,
        f.dailyLimitMin,
        f.breakEveryMin,
        f.autoLevel,
        now()
      )
      .run();
    return json({ profile: { id, ...f } }, 201);
  }

  const match = path.match(/^\/api\/profiles\/([0-9a-f-]{36})$/);
  if (match && method === 'PUT') {
    await profileOf(env, user.id, match[1]);
    const f = profileInput(await readBody(req));
    await env.DB.prepare(
      'UPDATE profiles SET name=?,grade=?,difficulty=?,subject=?,gender=?,avatar=?,daily_limit_min=?,break_every_min=?,auto_level=? WHERE id=? AND user_id=?'
    )
      .bind(
        f.name,
        f.grade,
        f.difficulty,
        f.subject,
        f.gender,
        f.avatar,
        f.dailyLimitMin,
        f.breakEveryMin,
        f.autoLevel,
        match[1],
        user.id
      )
      .run();
    return json({ profile: { id: match[1], ...f } });
  }
  if (match && method === 'DELETE') {
    await profileOf(env, user.id, match[1]);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM profile_state WHERE profile_id=? AND user_id=?').bind(match[1], user.id),
      env.DB.prepare('DELETE FROM play_results WHERE profile_id=? AND user_id=?').bind(match[1], user.id),
      env.DB.prepare('DELETE FROM profiles WHERE id=? AND user_id=?').bind(match[1], user.id),
    ]);
    return json({ ok: true });
  }

  // World state (coins, outfits, houses, learning stats, review queue) + how long the child played today.
  if (method === 'GET' && path === '/api/state') {
    const id = url.searchParams.get('profileId') || '';
    await profileOf(env, user.id, id);
    const offset = tzOffsetMs(url);
    const row = await env.DB.prepare('SELECT data,updated_at FROM profile_state WHERE profile_id=? AND user_id=?')
      .bind(id, user.id)
      .first<{ data: string; updated_at: number }>();
    const played = await env.DB.prepare(
      'SELECT COALESCE(SUM(duration_ms),0) ms FROM play_results WHERE profile_id=? AND user_id=? AND created_at>=?'
    )
      .bind(id, user.id, startOfLocalDay(now(), offset))
      .first<{ ms: number }>();
    let data: unknown = null;
    try {
      data = row ? JSON.parse(row.data) : null;
    } catch {
      data = null;
    }
    return json({ data, updatedAt: row?.updated_at || 0, playedTodayMs: played?.ms || 0 });
  }

  if (method === 'PUT' && path === '/api/state') {
    const d = await readBody(req, 150_000);
    const profile = await profileOf(env, user.id, String(d.profileId || ''));
    if (!d.data || typeof d.data !== 'object' || Array.isArray(d.data))
      throw new HttpError(400, 'Dữ liệu không hợp lệ');
    const raw = JSON.stringify(d.data);
    if (encoder.encode(raw).length > 120_000) throw new HttpError(413, 'PROFILE_STATE_TOO_LARGE: Dữ liệu quá lớn');
    const t = now();
    await env.DB.prepare(
      'INSERT INTO profile_state(profile_id,user_id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(profile_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at'
    )
      .bind(profile.id, user.id, raw, t)
      .run();
    return json({ ok: true, updatedAt: t });
  }

  if (method === 'GET' && path === '/api/progress') {
    const id = url.searchParams.get('profileId') || '';
    await profileOf(env, user.id, id);
    const offset = tzOffsetMs(url);
    const t = now();
    const since = startOfLocalDay(t, offset) - 13 * DAY_MS;
    const [agg, byDay, bySubject, byMode, history] = await env.DB.batch([
      env.DB.prepare(
        'SELECT COUNT(*) sessions,COALESCE(SUM(correct),0) correct,COALESCE(SUM(asked),0) asked,COALESCE(SUM(mistakes),0) mistakes,COALESCE(SUM(coins),0) coins,COALESCE(SUM(duration_ms),0) durationMs,COALESCE(SUM(moves),0) moves FROM play_results WHERE profile_id=? AND user_id=?'
      ).bind(id, user.id),
      env.DB.prepare(
        'SELECT CAST((created_at+?)/86400000 AS INTEGER) day,COUNT(*) sessions,SUM(correct) correct,SUM(asked) asked,SUM(duration_ms) durationMs,SUM(moves) moves FROM play_results WHERE profile_id=? AND user_id=? AND created_at>=? GROUP BY day ORDER BY day'
      ).bind(offset, id, user.id, since),
      env.DB.prepare(
        'SELECT subject,COUNT(*) sessions,SUM(correct) correct,SUM(asked) asked FROM play_results WHERE profile_id=? AND user_id=? GROUP BY subject ORDER BY subject'
      ).bind(id, user.id),
      env.DB.prepare(
        'SELECT mode,COUNT(*) sessions,SUM(correct) correct,SUM(asked) asked,SUM(duration_ms) durationMs,SUM(moves) moves FROM play_results WHERE profile_id=? AND user_id=? GROUP BY mode'
      ).bind(id, user.id),
      env.DB.prepare(
        'SELECT play_id,mode,grade,difficulty,subject,correct,asked,mistakes,coins,moves,duration_ms,created_at FROM play_results WHERE profile_id=? AND user_id=? ORDER BY created_at DESC LIMIT 30'
      ).bind(id, user.id),
    ]);
    return json({
      summary: agg.results[0] || {},
      today: Math.floor((t + offset) / DAY_MS),
      byDay: byDay.results,
      bySubject: bySubject.results,
      byMode: byMode.results,
      history: history.results,
    });
  }

  if (method === 'POST' && path === '/api/results') {
    const d = await readBody(req),
      profile = await profileOf(env, user.id, String(d.profileId || ''));
    const playId = String(d.playId || '');
    const ints = ['correct', 'asked', 'mistakes', 'coins', 'durationMs'].map((k) => Number(d[k]));
    if (
      !/^[0-9a-f-]{36}$/.test(playId) ||
      ints.some((n) => !Number.isSafeInteger(n) || n < 0) ||
      ints[0] > ints[1] ||
      ints[1] > 100 ||
      ints[3] > 10000 ||
      ints[4] > 3600000
    )
      throw new HttpError(400, 'Kết quả không hợp lệ');
    const mode = d.mode === undefined ? 'arena' : String(d.mode);
    if (!MODES.includes(mode)) throw new HttpError(400, 'Chế độ chơi không hợp lệ');
    const moves = intIn(d.moves, 0, 5000, 0);
    // Builder/Driving are always maths and Dance is English, whatever subject the profile is set to.
    const subject = intIn(d.subject, 0, 3, profile.subject);
    // With auto-level on, the level actually played can differ from the parent's base level.
    const difficulty = d.difficulty === undefined ? profile.difficulty : String(d.difficulty);
    if (!DIFFICULTIES.includes(difficulty)) throw new HttpError(400, 'Độ khó không hợp lệ');
    const [correct, asked, mistakes, coins, duration] = ints;
    await env.DB.prepare(
      'INSERT OR IGNORE INTO play_results(play_id,user_id,profile_id,grade,difficulty,subject,correct,asked,mistakes,coins,duration_ms,mode,moves,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(
        playId,
        user.id,
        profile.id,
        profile.grade,
        difficulty,
        subject,
        correct,
        asked,
        mistakes,
        coins,
        duration,
        mode,
        moves,
        now()
      )
      .run();
    return json({ ok: true, playId });
  }

  throw new HttpError(404, 'Không tìm thấy API');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const path = new URL(request.url).pathname;
      // Legacy admin endpoints are permanently disabled, including for app-session admins.
      if (path === '/api/product/admin' || path.startsWith('/api/product/admin/')) return json({ error: 'Sử dụng /admin/ qua Cloudflare Access' }, 410);
      if (isAdminPath(path)) return await adminRoute(request, env, {
        readBody, json, fail: (status, message) => { throw new HttpError(status, message); },
        mutationSafe, rateLimit: (purpose, max, ms) => rateLimit(request, env, purpose, max, ms)
      });
      if(path==='/api/study/question-source'){
        if(request.method!=='GET')return json({error:'MM_STUDY_METHOD_NOT_ALLOWED'},405,{Allow:'GET'});
        const config=await readStudyConfig(env.DB);
        return json({enabled:config.enabled},200,{'Cache-Control':'public, max-age=60'});
      }
      if(path==='/api/study/question-bank'){
        if(request.method!=='GET')return json({error:'Phương thức không hợp lệ'},405,{Allow:'GET'});
        const key=new URL(request.url).searchParams.get('key')??'';
        if(!isStudyBankKey(key))return json({error:'Lớp, môn hoặc độ khó không hợp lệ.'},400);
        const bank=await publicStudyBank(env.DB,env.ASSETS,new URL(request.url).origin,key);
        return json(bank);
      }
      if(path==='/api/ads/config'){
        if(request.method!=='GET')return json({error:'MM_ADS_METHOD_NOT_ALLOWED'},405,{Allow:'GET'});
        return json(await publicAdsConfig(request,env.DB));
      }
      if(path==='/ads.txt'){
        if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
        const body=await adsTxt(env.DB);
        return new Response(request.method==='HEAD'?null:body,{status:body?200:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
      }
      if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
      if (new URL(request.url).pathname === '/api/exams/fermat/catalog' && request.method === 'GET') return await fermatCatalog();
      if (typeof env.AUTH_PEPPER !== 'string' || env.AUTH_PEPPER.length < 32)
        throw new HttpError(503, 'Chưa cấu hình AUTH_PEPPER');
      if (path === '/api/exams/fermat/lookup') {
        if (request.method !== 'POST') return json({ error: 'Phương thức không hợp lệ' }, 405, { Allow: 'POST' });
        if (env.FERMAT_LOOKUP_ENABLED !== 'true') return json({ error: 'Tra cứu nội bộ chưa khả dụng' }, 503);
        mutationSafe(request);
        await rateLimit(request, env, 'fermat-lookup', 8, 60_000);
        const body = await readBody(request, 2048);
        let payload: URLSearchParams;
        try {
          payload = lookupPayload({ exam: body.exam, mode: body.mode, phone: body.phone,
            name: body.name, birthday: body.birthday, consent: body.consent });
          if (payload.get('thi') === '0') throw new Error('Invalid exam');
        } catch {
          return json({ error: 'Thông tin tra cứu không hợp lệ' }, 400);
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          // Fixed upstream only, no cookies, no redirect, no raw candidate HTML returned.
          const raw = await requestLookup(payload, { signal: controller.signal });
          return json(parseFermatRecords(raw, payload));
        } catch (error) {
          // Expose only fixed diagnostic codes and HTTP status, never provider body,
          // request payload, personal identifiers or raw exception messages.
          const code = error instanceof FermatUpstreamError ? error.code : 'UPSTREAM_NETWORK';
          const upstreamStatus = error instanceof FermatUpstreamError ? error.upstreamStatus : null;
          return json({ error: 'Fermat chưa phản hồi hợp lệ', code, upstreamStatus }, code === 'UPSTREAM_TIMEOUT' ? 504 : 502);
        } finally {
          clearTimeout(timer);
        }
      }
      return await api(request, env);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('monster_math_api_error', error instanceof Error ? error.name : 'unknown');
      return json({ error: 'Máy chủ gặp lỗi, hãy thử lại' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
