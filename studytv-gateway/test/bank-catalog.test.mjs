import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import worker, { StudyTvRoom } from "../src/index.mjs";

const root = new URL("../../studytv-poc/app/src/main/assets/banks/", import.meta.url);
const levels = ["medium", "hard", "very-hard"];
function harness() {
  const persisted = new Map();
  let socket = null;
  const room = new StudyTvRoom({
    storage: {get: async k => persisted.get(k), put: async (k,v) => persisted.set(k,v)},
    getWebSockets: () => socket ? [socket] : []
  }, {});
  const env = {
    STUDYTV_ADMIN_TOKEN: "test-browser", STUDYTV_DEVICE_TOKEN: "test-TV",
    STUDYTV_ROOM: {idFromName: name => name, get: () => room}
  };
  return {
    async request(path, body, status = body ? 202 : 200) {
      const r = await worker.fetch(new Request("https://worker.test/api/banks" + path, {
        method: body ? "POST" : "GET",
        headers: {authorization: "Bearer test-browser", "content-type": "application/json"},
        body: body ? JSON.stringify(body) : undefined
      }), env);
      assert.equal(r.status,status);
      return r.json();
    },
    connect() {
      socket = {messages: [], send(s){this.messages.push(JSON.parse(s));},
        serializeAttachment(a){this.attachment=a;}, deserializeAttachment(){return this.attachment;}};
      return socket;
    },
    message: body => room.webSocketMessage(socket, JSON.stringify(body)),
    disconnect(){socket=null;}
  };
}

test("checked-in count index equals all 60 static files", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/sync-bank-counts.mjs",import.meta.url)), "--check"]);
});

test("reported v4 uses exact bundled counts in list, by grade, per level and TV selection", async t => {
  const api = harness(), ws = api.connect();
  await api.message({type:"hello",version:4});
  assert.equal(ws.messages.at(-1).version,4);
  await api.message({type:"status",version:4});
  const list = await api.request("");
  assert.equal(list.catalogVersion,4);
  assert.equal(list.countsMatchReportedVersion,true);
  assert.equal(list.banks.length,15);
  let grandTotal=0;
  for (let grade=1;grade<=5;grade++) for (const level of levels) {
    const counts = [0,1,2,3].map(subject => {
      const file = grade + "_" + subject + "_" + level + ".json";
      return JSON.parse(readFileSync(new URL(file,root),"utf8")).questions.length;
    });
    const total = counts.reduce((a,b)=>a+b,0);
    const item = list.banks.find(b=>b.grade===grade && b.level===level);
    assert.deepEqual(item.counts,counts);
    assert.equal(item.total,total);
    const detail = await api.request("/" + grade + "?level=" + level);
    assert.deepEqual(detail.byLevel[level],item);
    assert.deepEqual(detail.counts,counts);
    assert.equal(detail.questionsPerLevel,total);
    const result = await api.request("/select",{grade,level});
    assert.equal(result.total,total);
    assert.deepEqual(ws.messages.at(-1),{type:"bank-selection",grade,level,version:4});
    grandTotal+=total;
  }
  t.diagnostic("v4 staged snapshot: "+grandTotal+" questions in 60 files");
  api.disconnect();
  assert.equal((await api.request("")).catalogVersion,4);
  api.connect();
  assert.equal((await api.request("")).catalogVersion,3, "Replacement TV must report its own version");
  await api.request("/1?level=invalid",null,400);
  await api.request("/generate",{grade:1},410);
});

test("v3 counts stay fixed; unsupported or unreported TVs only see a labelled reference", async () => {
  for (const version of [null,2,3,5]) {
    const api = harness();
    if(version!==null) {
      api.connect();
      await api.message({type:"status",version});
    }
    const list = await api.request("");
    assert.equal(list.catalogVersion,3);
    assert.equal(list.reportedBankVersion,version);
    assert.equal(list.countsMatchReportedVersion,version===3);
    assert.equal(list.banks.reduce((n,b)=>n+b.total,0),3150);
    for (const b of list.banks) {
      assert.equal(b.version,3);
      assert.deepEqual(b.counts,[b.grade===3?100:50,50,50,50]);
      const result=await api.request("/select",{grade:b.grade,level:b.level});
      assert.equal(result.total,b.total);
      assert.equal(result.catalogVersion,3);
    }
  }
});
