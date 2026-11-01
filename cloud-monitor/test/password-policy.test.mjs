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
