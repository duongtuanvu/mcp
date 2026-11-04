import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const get = (text, binding) => {
 const block = text.split('[[d1_databases]]').slice(1).find(x => x.match(/binding\s*=\s*"([^"]+)"/)?.[1] === binding);
 if (!block) return null;
 return {
   name: block.match(/database_name\s*=\s*"([^"]+)"/)?.[1],
   id: block.match(/database_id\s*=\s*"([^"]+)"/)?.[1]
 };
};
test('Production Cloudflare configurations use active databases and workers', async () => {
 const monitor = await read('../wrangler.release.toml');
 const provision = await read('../../cloudflare-provisioner/wrangler.toml');
 assert.match(monitor, /^name = "linsumi-monitor"$/m);
 assert.match(provision, /^name = "linsumi-provisioner"$/m);
 assert.match(provision, /pattern = "connect\.linhsumi\.io\.vn"/);
 assert.deepEqual(get(monitor, 'DB'), {
   name: 'linsumi-monitor-db', id: 'dffdf5ff-80c3-442a-8f86-88c5d892fffc'
 });
 assert.deepEqual(get(provision, 'DB'), {
   name: 'linsumi-provision-db', id: 'cd54c770-a8db-4846-b68f-1913b3422144'
 });
 assert.deepEqual(get(monitor, 'PROVISION_DB'), get(provision, 'DB'));
 assert.doesNotMatch(monitor, /mcp-device-provisioning|linsumi-monitor-v2-db/);
 assert.doesNotMatch(provision, /mcp-device-provisioning/);
 assert.match(monitor, /bucket_name = "linsumi-files"/);
});
