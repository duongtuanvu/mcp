import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordMeetsPolicy} from '../src/auth-policy.mjs';

test('new passwords require 8-128 chars, uppercase, lowercase, number and symbol',()=>{
 for(const p of ['Aa1@bcde','Aa1@bcdef','Superadmin@123','Strong#2026Pass'])
  assert.equal(passwordMeetsPolicy(p),true,p);
 for(const p of ['Aa1@bcd','abcdefgh','ABCDEFG1!','Abcdefgh!','Abcdefg1','Abcdefg1 ','Aa1 bcdef',''])
  assert.equal(passwordMeetsPolicy(p),false,p);
 assert.equal(passwordMeetsPolicy('Aa1@'+'a'.repeat(124)),true);
 assert.equal(passwordMeetsPolicy('Aa1@'+'a'.repeat(125)),false);
 assert.equal(passwordMeetsPolicy(null),false);
});

test('temporary password change shows requirements below input',async()=>{
 const fs=await import('node:fs/promises');
 const shell=await fs.readFile(new URL('../frontend/shell.html',import.meta.url),'utf8');
 const css=await fs.readFile(new URL('../public/ui-v4-live.css',import.meta.url),'utf8');
 const start=shell.indexOf('id="force-password-form"');
 const end=shell.indexOf('</form>',start);
 assert.ok(start>=0&&end>start);
 const form=shell.slice(start,end);
 assert.match(form,/id="force-new-password"[^>]+aria-describedby="force-password-requirements"/);
 assert.match(form,/id="force-password-requirements" class="password-requirements-note"/);
 assert.ok(form.indexOf('id="force-new-password"')<form.indexOf('id="force-password-requirements"'));
 for(const word of ['8–128 ký tự','chữ hoa','chữ thường','chữ số','ký tự đặc biệt'])
  assert.ok(form.includes(word),'Missing: '+word);
 assert.match(css,/\.auth-extra-form \.password-requirements-note\{/);
});
