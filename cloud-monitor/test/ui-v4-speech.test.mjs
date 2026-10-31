import test from 'node:test';
import assert from 'node:assert/strict';
import {setupSpeechInput} from '../public/ui-v4-speech.mjs';

class FakeElement extends EventTarget {
  constructor() {
    super();
    this.value = '';
    this.maxLength = 8000;
    this.hidden = true;
    this.disabled = false;
    this.title = '';
    this.textContent = '';
    this.attributes = {};
    this.dataset = {};
    const classes = new Set();
    this.classList = {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name)
    };
  }
  blur() { this.blurred = true; }
  setAttribute(name, value) { this.attributes[name] = value; }
  click() { this.dispatchEvent(new Event('click')); }
}
class FakeRecognition {
  static latest;
  constructor() { FakeRecognition.latest = this; }
  start() { this.started = true; }
  stop() { this.stopped = true; }
  abort() { this.aborted = true; }
  result(...text) {
    this.onresult?.({results: text.map(transcript => [{transcript}])});
  }
  end() { this.onend?.(); }
  error(error) { this.onerror?.({error}); }
}
function fixture({supported = true, isAppleMobile = false} = {}) {
  const button = new FakeElement(), input = new FakeElement();
  const status = new FakeElement(), composer = new FakeElement();
  const notices = [];
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = new EventTarget();
  globalThis.document.hidden = false;
  globalThis.window = new EventTarget();
  const voice = setupSpeechInput({
    button, input, status, composer,
    RecognitionClass: supported ? FakeRecognition : null,
    isAppleMobile,
    notify: (...args) => notices.push(args)
  });
  const restore = () => { globalThis.document = oldDocument; globalThis.window = oldWindow; };
  return {button, input, status, composer, notices, voice, restore};
}
test('dictation appends to an existing draft without submitting it', () => {
  const f = fixture();
  try {
    f.input.value = 'Mở thư mục';
    let submits = 0;
    f.composer.addEventListener('submit', () => submits++);
    f.button.click();
    const rec = FakeRecognition.latest;
    assert.equal(rec.lang, 'vi-VN');
    assert.equal(f.input.blurred, true);
    assert.equal(f.button.attributes['aria-pressed'], 'true');
    rec.result('và xem', 'file Excel');
    assert.equal(f.input.value, 'Mở thư mục và xem file Excel');
    rec.result('và xem các', 'file Excel mới');
    assert.equal(f.input.value, 'Mở thư mục và xem các file Excel mới');
    rec.end();
    assert.equal(f.voice.isListening(), false);
    assert.equal(submits, 0);
    assert.equal(f.input.value, 'Mở thư mục và xem các file Excel mới');
  } finally { f.restore(); }
});
test('a Send while listening stops recognition without sending a job', () => {
  const f = fixture();
  try {
    let sends = 0;
    f.composer.addEventListener('submit', () => sends++);
    f.button.click();
    const rec = FakeRecognition.latest;
    rec.result('Kiểm tra file');
    const sent = f.composer.dispatchEvent(new Event('submit', {cancelable:true}));
    assert.equal(sent, false);
    assert.equal(sends, 0);
    assert.equal(rec.stopped, true);
    assert.equal(f.button.disabled, true);
    rec.result('Kiểm tra file Excel');
    rec.end();
    assert.equal(f.input.value, 'Kiểm tra file Excel');
    f.composer.dispatchEvent(new Event('submit', {cancelable:true}));
    assert.equal(sends, 1);
  } finally { f.restore(); }
});
test('manual edits, cancellation and stale callbacks never overwrite text', () => {
  const f = fixture();
  try {
    f.button.click();
    const rec = FakeRecognition.latest;
    rec.result('Bản nháp');
    f.input.value = 'Bản nháp đã sửa';
    f.input.dispatchEvent(new Event('input'));
    assert.equal(rec.aborted, true);
    rec.result('Nội dung đến muộn');
    assert.equal(f.input.value, 'Bản nháp đã sửa');
    f.button.click();
    const rec2 = FakeRecognition.latest;
    f.voice.cancel();
    rec2.result('Đến muộn lần hai');
    assert.equal(f.input.value, 'Bản nháp đã sửa');
  } finally { f.restore(); }
});
test('permission failures preserve the text and explain the problem', () => {
  const f = fixture();
  try {
    f.input.value = 'Câu đã viết';
    f.button.click();
    FakeRecognition.latest.error('not-allowed');
    assert.equal(f.input.value, 'Câu đã viết');
    assert.equal(f.voice.isListening(), false);
    assert.match(f.notices[0][0], /quyền/);
  } finally { f.restore(); }
});
test('unsupported browsers retain ordinary text composer', () => {
  const f = fixture({supported:false});
  try {
    assert.equal(f.button.disabled, true);
    assert.match(f.button.title, /chưa hỗ trợ/);
    assert.equal(f.voice.isListening(), false);
  } finally { f.restore(); }
});

test('iOS permission transition must not cancel recognition', () => {
  const f = fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    assert.equal(rec.continuous,false,'Safari uses short utterances');
    globalThis.document.hidden=true;
    globalThis.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(f.voice.isListening(),true,'permission prompt must not abort');
    assert.equal(rec.aborted,undefined);
    rec.onstart?.();
    rec.result('Hôm nay là thứ mấy');
    rec.end();
    assert.equal(f.input.value,'Hôm nay là thứ mấy');
    assert.equal(f.button.attributes['aria-pressed'],'false');
    assert.equal(f.status.hidden,false,'final recognition status remains visible');
    assert.match(f.status.textContent,/Kiểm tra/);
  } finally {f.restore();}
});

test('Safari silent end must show a persistent explanation, not disappear', () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.button.click();
    FakeRecognition.latest.end();
    assert.equal(f.voice.isListening(),false);
    assert.equal(f.status.dataset.state,'error');
    assert.match(f.status.textContent,/chưa nhận được chữ/);
    f.button.click();
    assert.equal(f.status.dataset.state,'starting');
    FakeRecognition.latest.result('Nội dung sau khi thử lại');
    FakeRecognition.latest.end();
    assert.equal(f.input.value,'Nội dung sau khi thử lại');
    assert.equal(f.status.dataset.state,'complete');
  } finally {f.restore();}
});

test('desktop still cancels active speech when document becomes hidden', () => {
  const f=fixture();
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    rec.onstart?.();
    globalThis.document.hidden=true;
    globalThis.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(rec.aborted,true);
    assert.equal(f.voice.isListening(),false);
  } finally {f.restore();}
});

test('service errors retain the draft and expose an actionable status', () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.input.value='Đoạn cần giữ';
    f.button.click();
    FakeRecognition.latest.error('network');
    assert.equal(f.input.value,'Đoạn cần giữ');
    assert.equal(f.status.hidden,false);
    assert.equal(f.status.dataset.state,'error');
    assert.match(f.status.textContent,/mạng/);
  } finally {f.restore();}
});

test('unexpected Safari aborted error is visible, but explicit cancel is silent', () => {
  const f = fixture({isAppleMobile:true});
  try {
    f.button.click();
    FakeRecognition.latest.error('aborted');
    assert.equal(f.voice.isListening(),false);
    assert.equal(f.status.dataset.state,'error');
    assert.match(f.status.textContent,/aborted/);
    assert.equal(f.notices.length,1);
    f.button.click();
    const prior=FakeRecognition.latest;
    f.voice.cancel();
    prior.error('aborted');
    assert.equal(f.status.hidden,true);
    assert.equal(f.notices.length,1,'explicit cancellation must not show false errors');
  } finally { f.restore(); }
});

test('Safari natural recognition end aborts native capture exactly once and auto-hides success', async () => {
  const f = fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    rec.onstart?.();
    rec.result('Alô 123456789');
    rec.end();
    assert.equal(rec.aborted,true,'Safari recognizer must be explicitly released after end');
    assert.equal(rec.onresult,null,'stale recognition callbacks must be detached');
    assert.equal(rec.onend,null,'end handler must not be retained after release');
    assert.equal(f.voice.isListening(),false);
    assert.equal(f.input.value,'Alô 123456789','dictated text must stay in draft');
    assert.equal(f.status.dataset.state,'complete');
    await new Promise(resolve=>setTimeout(resolve,2950));
    assert.equal(f.status.hidden,true,'success tooltip should disappear automatically');
    assert.equal(f.input.value,'Alô 123456789','auto-dismiss must not clear the draft');
  } finally {f.voice.cancel();f.restore();}
});

test('Safari speech-end stops gracefully, final transcript persists, native mic is released', () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    rec.onstart?.();
    rec.onspeechend?.();
    assert.equal(rec.stopped,true,'speech-end must call stop to flush final result');
    assert.equal(f.button.disabled,true,'finish is pending');
    rec.result('Bài kiểm tra');
    rec.end();
    assert.equal(rec.aborted,true);
    assert.equal(f.button.disabled,false);
    assert.equal(f.input.value,'Bài kiểm tra');
  } finally {f.voice.cancel();f.restore();}
});

test('Safari final result triggers stop and releases audio when end fires', () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    rec.onresult({results:[Object.assign([{transcript:'Xin chào'}],{isFinal:true})]});
    assert.equal(rec.stopped,true);
    rec.end();
    assert.equal(rec.aborted,true);
    assert.equal(f.input.value,'Xin chào');
    assert.equal(f.voice.isListening(),false);
  } finally {f.voice.cancel();f.restore();}
});

test('manual microphone cancel and errors release native audio capture', () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    f.voice.cancel();
    assert.equal(rec.aborted,true);
    assert.equal(f.status.hidden,true);
    f.button.click();
    const second=FakeRecognition.latest;
    second.error('network');
    assert.equal(second.aborted,true);
    assert.equal(f.status.dataset.state,'error');
  } finally {f.voice.cancel();f.restore();}
});

test('fallback finalizer releases capture if WebKit omits recognition.onend', async () => {
  const f=fixture({isAppleMobile:true});
  try {
    f.button.click();
    const rec=FakeRecognition.latest;
    rec.result('Lưu bản nháp');
    f.button.click();
    assert.equal(rec.stopped,true);
    await new Promise(resolve=>setTimeout(resolve,2600));
    assert.equal(rec.aborted,true);
    assert.equal(f.voice.isListening(),false);
    assert.equal(f.input.value,'Lưu bản nháp');
  } finally {f.voice.cancel();f.restore();}
});
