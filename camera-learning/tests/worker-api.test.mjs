// End-to-end check of the Cloudflare Worker API against a real (local, in-memory) D1 database.
// It also proves that migration 0002 upgrades a database that already contains production-shaped
// rows created under migration 0001. Uses miniflare + esbuild, which ship with wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { TOPIC_CATALOG } from '../src/game/curriculum-index.mjs';

let Miniflare, build;
try {
  ({ Miniflare } = await import('miniflare'));
  ({ build } = await import('esbuild'));
} catch {
  /* optional tooling missing: the test below is skipped */
}

const statements = async (file) =>
  (await fs.readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'))
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

test(
  'Worker API + D1: migration upgrade, profiles with gender, results by mode, state sync, account deletion',
  { skip: !Miniflare || !build ? 'miniflare/esbuild not available' : false, timeout: 120000 },
  async () => {
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL('../worker/index.ts', import.meta.url))],
      bundle: true,
      format: 'esm',
      target: 'es2022',
      write: false,
      logLevel: 'silent',
    });
    const mf = new Miniflare({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: '2025-10-01',
      d1Databases: { DB: 'monster-math-test' },
      bindings: { AUTH_PEPPER: 'p'.repeat(64) },
    });

    let cookie = '';
    const call = async (path, method = 'GET', body) => {
      const response = await mf.dispatchFetch('https://game.test/api/' + path, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(cookie ? { Cookie: cookie } : {}),
          Origin: 'https://game.test',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: response.status, data: await response.json() };
    };

    try {
      const db = await mf.getD1Database('DB');
      for (const sql of await statements('0001_init.sql')) await db.prepare(sql).run();

      // A family that registered before this release (old schema, old Worker).
      const password = 'Monster-Math-2026!';
      let r = await call('auth/register', 'POST', { email: 'Parent@Example.com', password });
      assert.equal(r.status, 201);
      assert.match(r.data.recoveryCode, /^[0-9A-F]{32}$/);
      const userId = r.data.user.id;
      const legacyProfile = '11111111-1111-4111-8111-111111111111';
      await db
        .prepare('INSERT INTO profiles(id,user_id,name,grade,difficulty,subject,created_at) VALUES(?,?,?,?,?,?,?)')
        .bind(legacyProfile, userId, 'Bắp', 2, 'medium', 0, Date.now())
        .run();
      await db
        .prepare(
          'INSERT INTO play_results(play_id,user_id,profile_id,grade,difficulty,subject,correct,asked,mistakes,coins,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)'
        )
        .bind('22222222-2222-4222-8222-222222222222', userId, legacyProfile, 2, 'medium', 0, 4, 5, 1, 90, 120000, Date.now())
        .run();

      // Upgrade in place.
      for (const sql of await statements('0002_profiles_modes_state.sql')) await db.prepare(sql).run();

      for (const sql of await statements('0003_contact.sql')) await db.prepare(sql).run();
      // Public contact is real persistence, independent of parent authentication.
      const signedIn = cookie;
      cookie = '';
      const contact = { email: 'adult@example.com', topic: 'camera', message: 'Xin hướng dẫn sử dụng camera', website: '', consent: true };
      assert.equal((await call('contact', 'POST', { ...contact, consent: false })).status, 400);
      assert.equal((await call('contact', 'POST', { ...contact, website: 'spam' })).status, 400);
      assert.equal((await call('contact', 'POST', { ...contact, email: 'invalid' })).status, 400);
      const submitted = await call('contact', 'POST', contact);
      assert.equal(submitted.status, 201);
      const stored = await db.prepare('SELECT email,topic,message FROM contact_messages WHERE id=?').bind(submitted.data.id).first();
      assert.deepEqual(stored, { email: contact.email, topic: contact.topic, message: contact.message });
      const foreignContact = await mf.dispatchFetch('https://game.test/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test' },
        body: JSON.stringify(contact)
      });
      assert.equal(foreignContact.status, 403);
      await foreignContact.arrayBuffer();
      for (let i = 0; i < 3; i++) assert.equal((await call('contact', 'POST', contact)).status, 201);
      assert.equal((await call('contact', 'POST', contact)).status, 429);
      assert.equal((await call('me')).status, 401);
      cookie = signedIn;

      r = await call('profiles');
      assert.equal(r.status, 200);
      assert.deepEqual(
        { ...r.data.profiles[0], created_at: 0 },
        {
          id: legacyProfile,
          name: 'Bắp',
          grade: 2,
          difficulty: 'medium',
          subject: 0,
          gender: 'boy',
          avatar: -1,
          dailyLimitMin: 0,
          breakEveryMin: 15,
          autoLevel: 1,
          created_at: 0,
        },
        'existing profiles get safe defaults for the new columns'
      );

      // New profile: a girl, with parent limits.
      r = await call('profiles', 'POST', {
        name: 'Mimi',
        grade: 3,
        difficulty: 'hard',
        subject: 3,
        gender: 'girl',
        avatar: 3,
        dailyLimitMin: 30,
        breakEveryMin: 10,
        autoLevel: false,
      });
      assert.equal(r.status, 201);
      const girl = r.data.profile.id;
      assert.equal(r.data.profile.gender, 'girl');
      assert.equal(r.data.profile.autoLevel, 0, 'the parent can switch auto-level off');

      // An older client that does not know about gender still works.
      r = await call('profiles/' + legacyProfile, 'PUT', { name: 'Bắp', grade: 3, difficulty: 'medium', subject: 0 });
      assert.equal(r.status, 200);
      assert.equal(r.data.profile.gender, 'boy');
      assert.equal((await call('profiles', 'POST', { name: 'X', grade: 3, difficulty: 'hard', subject: 0, gender: 'robot' })).status, 400);

      // Results: arena (profile subject) and builder (always maths), idempotent by playId.
      const arena = {
        profileId: girl,
        playId: '33333333-3333-4333-8333-333333333333',
        mode: 'arena',
        subject: 3,
        correct: 4,
        asked: 5,
        mistakes: 1,
        coins: 125,
        moves: 7,
        durationMs: 180000,
      };
      assert.equal((await call('results', 'POST', arena)).status, 200);
      assert.equal((await call('results', 'POST', arena)).status, 200, 'retry of the same play is accepted');
      assert.equal(
        (
          await call('results', 'POST', {
            ...arena,
            playId: '44444444-4444-4444-8444-444444444444',
            mode: 'builder',
            subject: 0,
            difficulty: 'very-hard',
            correct: 5,
            asked: 5,
            mistakes: 0,
            moves: 0,
          })
        ).status,
        200
      );
      assert.equal((await call('results', 'POST', { ...arena, playId: '55555555-5555-4555-8555-555555555555', mode: 'cheat' })).status, 400);
      assert.equal((await call('results', 'POST', { ...arena, playId: '55555555-5555-4555-8555-555555555556', difficulty: 'impossible' })).status, 400);
      assert.equal((await call('results', 'POST', { ...arena, playId: '66666666-6666-4666-8666-666666666666', correct: 9 })).status, 400);

      r = await call('progress?profileId=' + girl + '&tz=420');
      assert.equal(r.status, 200);
      assert.equal(r.data.summary.sessions, 2, 'the duplicate submission was not double counted');
      assert.equal(r.data.summary.moves, 7);
      assert.equal(r.data.summary.durationMs, 360000);
      assert.deepEqual(
        r.data.byMode.map((m) => m.mode).sort(),
        ['arena', 'builder']
      );
      assert.deepEqual(
        r.data.bySubject.map((s) => [s.subject, s.correct, s.asked]),
        [
          [0, 5, 5],
          [3, 4, 5],
        ]
      );
      assert.equal(r.data.byDay.length, 1);
      assert.equal(r.data.byDay[0].day, r.data.today);
      assert.deepEqual(
        r.data.history.map((h) => [h.mode, h.difficulty]).sort(),
        [
          ['arena', 'hard'],
          ['builder', 'very-hard'],
        ],
        'the level actually played is stored with each result'
      );

      // Legacy rows are reported as arena sessions.
      r = await call('progress?profileId=' + legacyProfile);
      assert.equal(r.data.history[0].mode, 'arena');
      assert.equal(r.data.history[0].moves, 0);

      // World-state sync.
      r = await call('state?profileId=' + girl + '&tz=420');
      assert.equal(r.status, 200);
      assert.equal(r.data.data, null);
      assert.equal(r.data.playedTodayMs, 360000);
      const topicIds=TOPIC_CATALOG['3-0'].slice(0,3).map(t=>t.id);
      const englishIds=TOPIC_CATALOG['3-1'].slice(0,1).map(t=>t.id);
      const learningStats=Object.fromEntries(Object.entries(TOPIC_CATALOG).flatMap(([key,topics])=>key.endsWith('-3')?[]:topics.map(t=>['s'+key.split('-')[1]+':'+t.id,{correct:17,total:23}])));
      assert.equal(Object.keys(learningStats).length,572);
      const world = { coins: 165, xp: 60, selectedOutfit: 'rose', focusTopics: {'3-0':topicIds,'3-1':englishIds}, learningStats, reviewQueue: { '3-hard-3': [4, 9], '3-medium-0-v7':[123456789012], '3-hard-0-v7':[234567890123] }, updatedAt: 123 };
      assert.equal((await call('state', 'PUT', { profileId: girl, data: world })).status, 200);
      r = await call('state?profileId=' + girl);
      assert.deepEqual(r.data.data, world);
      assert.ok(r.data.updatedAt > 0);
      assert.equal((await call('state', 'PUT', { profileId: girl, data: [1, 2] })).status, 400);
      assert.equal((await call('state', 'PUT', { profileId: girl, data: { blob: 'x'.repeat(120001) } })).status, 413);
      assert.equal((await call('state', 'PUT', { profileId: girl, data: { blob: '\u0111'.repeat(60001) } })).status, 413);
      assert.equal((await call('state', 'PUT', { profileId: girl, data: { blob: 'x'.repeat(150001) } })).status, 413);
      r=await call('state?profileId='+girl);
      assert.deepEqual(r.data.data,world,'Rejected oversized state must not overwrite existing profile');

      // Another family cannot read or write this child's data.
      const parentCookie = cookie;
      cookie = '';
      r = await call('auth/register', 'POST', { email: 'other@example.com', password });
      assert.equal(r.status, 201);
      assert.equal((await call('progress?profileId=' + girl)).status, 404);
      assert.equal((await call('state?profileId=' + girl)).status, 404);
      assert.equal((await call('state', 'PUT', { profileId: girl, data: world })).status, 404);
      assert.equal((await call('results', 'POST', { ...arena, playId: '77777777-7777-4777-8777-777777777777' })).status, 404);
      cookie = parentCookie;

      // Cross-site writes are refused.
      const foreign = await mf.dispatchFetch('https://game.test/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: 'https://evil.test' },
        body: JSON.stringify({ name: 'Z', grade: 1, difficulty: 'medium', subject: 0 }),
      });
      assert.equal(foreign.status, 403);
      await foreign.arrayBuffer();

      // Deleting a profile removes its results and state.
      assert.equal((await call('profiles/' + girl, 'DELETE', {})).status, 200);
      const left = await db.prepare('SELECT (SELECT COUNT(*) FROM play_results WHERE profile_id=?1) results,(SELECT COUNT(*) FROM profile_state WHERE profile_id=?1) states').bind(girl).first();
      assert.deepEqual(left, { results: 0, states: 0 });

      // Account deletion needs the password and erases everything that belonged to the family.
      assert.equal((await call('auth/delete-account', 'POST', { password: 'wrong-password' })).status, 401);
      assert.equal((await call('auth/delete-account', 'POST', { password })).status, 200);
      assert.equal((await call('me')).status, 401);
      const remaining = await db
        .prepare(
          'SELECT (SELECT COUNT(*) FROM users WHERE id=?1) users,(SELECT COUNT(*) FROM profiles WHERE user_id=?1) profiles,(SELECT COUNT(*) FROM play_results WHERE user_id=?1) results,(SELECT COUNT(*) FROM sessions WHERE user_id=?1) sessions'
        )
        .bind(userId)
        .first();
      assert.deepEqual(remaining, { users: 0, profiles: 0, results: 0, sessions: 0 });
      assert.equal((await db.prepare('SELECT COUNT(*) n FROM users').first()).n, 1, 'the other family is untouched');
    } finally {
      await mf.dispose();
    }
  }
);
