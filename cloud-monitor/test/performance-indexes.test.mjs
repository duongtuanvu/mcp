import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeEnv} from './live-fixture.mjs';

test('additive D1 performance migration has idempotent indexes',()=>{
 const {DB}=makeEnv(),db=DB.sqlite;
 const sql=fs.readFileSync(new URL('../migration-performance-indexes.sql',import.meta.url),'utf8');
 db.exec(sql);
 db.exec(sql);
 const indexes=db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_ai_jobs_%'").all().map(x=>x.name);
 assert.ok(indexes.includes('idx_ai_jobs_global_created'));
 assert.ok(indexes.includes('idx_ai_jobs_terminal_finished'));
 const global=db.prepare('EXPLAIN QUERY PLAN SELECT id FROM ai_jobs WHERE created_at BETWEEN ? AND ? ORDER BY created_at DESC LIMIT 8').all(1,2);
 assert.ok(global.some(x=>x.detail.includes('idx_ai_jobs_global_created')),JSON.stringify(global));
 const retention=db.prepare("EXPLAIN QUERY PLAN SELECT id FROM ai_jobs WHERE status IN ('completed','failed','cancelled','needs_review') AND finished_at IS NOT NULL AND finished_at<? AND prompt<>? ORDER BY finished_at ASC LIMIT ?").all(2,'expired',100);
 assert.ok(retention.some(x=>x.detail.includes('idx_ai_jobs_terminal_finished')),JSON.stringify(retention));
});
