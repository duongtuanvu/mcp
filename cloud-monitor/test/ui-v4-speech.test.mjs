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
function fixture({supported = true} = {}) {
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
