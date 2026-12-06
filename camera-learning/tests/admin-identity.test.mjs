import test from 'node:test';
import assert from 'node:assert/strict';
import {adminEmails,isAccessAdmin} from '../worker/admin-identity.mjs';
test('Explicit exact email allowlist fails closed',()=>{
 for(const raw of [undefined,'','*','@example.test','*.example.test','admin@example.test,','admin@example.test,*'])assert.equal(adminEmails(raw),null);
 const allowed=adminEmails(' Admin@Example.test , owner@example.test ');
 assert.equal(isAccessAdmin(allowed,{email:'admin@example.test'}),true);
 for(const email of ['evil@example.test','admin@example.test.evil','admin+alias@example.test','xadmin@example.test'])assert.equal(isAccessAdmin(allowed,{email}),false);
 assert.equal(isAccessAdmin(null,{email:'admin@example.test'}),false);
 assert.equal(isAccessAdmin(allowed,null),false);
});
