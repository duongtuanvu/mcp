const { listConnections } = await import('../src/db.js');
const list = await listConnections();
console.log(JSON.stringify(list, null, 2));
