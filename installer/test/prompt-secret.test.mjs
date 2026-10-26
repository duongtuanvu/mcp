import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {promptSecret} from '../config.mjs';

function fakeTerminal(){
  class FakeInput extends EventEmitter {
    isTTY=true;
    isRaw=false;
    rawChanges=[];
    resume(){this.resumed=true;}
    pause(){this.resumed=false;}
    setEncoding(value){this.encoding=value;}
    setRawMode(value){this.isRaw=value;this.rawChanges.push(value);}
  }
  const input=new FakeInput();
  const output={text:'',write(chunk){this.text+=String(chunk);}};
  return {input,output};
}

test('promptSecret: paste shows masked characters and live length, never exposes token',async()=>{
  const {input,output}=fakeTerminal();
  const token='eyJ'+('Q'.repeat(240))+'Z';
  const pending=promptSecret('Cloudflare tunnel token',{input,output});
  input.emit('data',token);
  assert.match(output.text,/\[244 ký tự\]/);
  assert.match(output.text,/\*{12}\.\.\./);
  assert.equal(output.text.includes(token),false);
  input.emit('data','\r\n');
  assert.equal(await pending,token);
  assert.match(output.text,/Đã nhận 244 ký tự/);
  assert.equal(input.isRaw,false);
  assert.equal(input.listenerCount('data'),0);
});

test('promptSecret: backspace, ctrl+u and Unicode input update the count',async()=>{
  const {input,output}=fakeTerminal();
  const pending=promptSecret('Token',{input,output});
  input.emit('data','abc');
  input.emit('data','\u007f');
  assert.match(output.text,/\[2 ký tự\]/);
  input.emit('data','\u0015');
  assert.match(output.text,/\[0 ký tự\]/);
  input.emit('data','é😊');
  input.emit('data','\n');
  assert.equal(await pending,'é😊');
  assert.match(output.text,/Đã nhận 2 ký tự/);
});

test('promptSecret: ctrl+c cancels and restores terminal mode',async()=>{
  const {input,output}=fakeTerminal();
  const pending=promptSecret('Token',{input,output});
  input.emit('data','temporary-secret');
  input.emit('data','\u0003');
  await assert.rejects(pending,/Cancelled/);
  assert.equal(output.text.includes('temporary-secret'),false);
  assert.deepEqual(input.rawChanges,[true,false]);
  assert.equal(input.listenerCount('data'),0);
});

test('promptSecret: terminal disconnect rejects and cleans up',async()=>{
  const {input}=fakeTerminal();
  const pending=promptSecret('Token',{input,output:{write(){}}});
  input.emit('end');
  await assert.rejects(pending,/Terminal input closed/);
  assert.equal(input.isRaw,false);
});

test('promptSecret: noninteractive input is rejected',async()=>{
  const {input,output}=fakeTerminal();
  input.isTTY=false;
  await assert.rejects(()=>promptSecret('Token',{input,output}),/Interactive terminal required/);
});
