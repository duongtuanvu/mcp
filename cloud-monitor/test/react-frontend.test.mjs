import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const read=p=>fs.readFile(new URL('../'+p,import.meta.url),'utf8');
test('React view retains V4 secure DOM boundaries and backend adapter',async()=>{
 const shell=await read('frontend/shell.html'),app=await read('frontend/src/main.tsx');
 for(const id of ['auth-screen','login-form','two-factor-login-form','linsumi-app','page-chat','conversation-list','chat-mic','chat-text','composer','page-settings','job-actions-dialog'])
  assert.ok(shell.includes('id="'+id+'"'),'missing '+id);
 assert.ok(!shell.includes('<script'),'shell must not contain executable scripts');
 assert.ok(!shell.includes('id="mobile-quick-nav"'),'mobile menu is React-owned');
 for(const fragment of ['createRoot(root).render(<App/>)','function MobileMenu()','React.createElement','ui-v4-live.mjs'])
  assert.ok(app.includes(fragment),fragment);
});
test('Vite emits a React entry while preserving existing Cloudflare public files',async()=>{
 const vite=await read('vite.config.js'),pkg=JSON.parse(await read('package.json'));
 assert.ok(vite.includes('emptyOutDir:false'));
 assert.ok(vite.includes("outDir:path.join(dir,'public')"));
 assert.equal(pkg.dependencies.react,'19.2.0');
 assert.ok(pkg.scripts['build:frontend']);
});
