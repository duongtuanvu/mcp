// Speech-to-text is input-only. Only the existing Chat composer may submit a prompt.
export function setupSpeechInput({
  button, input, status, composer, notify = () => {},
  RecognitionClass = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
}) {
  if (!RecognitionClass) {
    button.disabled = true;
    button.title = 'Trình duyệt này chưa hỗ trợ nhập bằng giọng nói';
    button.setAttribute('aria-label', button.title);
    return {cancel() {}, isListening: () => false};
  }

  let current = null;
  let applying = false;

  function setIdle() {
    current = null;
    button.disabled = false;
    button.classList.remove('is-listening');
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Nhập bằng giọng nói');
    button.title = 'Nhập bằng giọng nói';
    status.hidden = true;
    status.textContent = '';
  }

  function cancel() {
    const session = current;
    if (!session) return;
    setIdle();
    try { session.recognition.abort(); } catch { /* Already stopped by browser. */ }
  }

  function stop() {
    if (!current || current.stopping) return;
    current.stopping = true;
    button.disabled = true;
    status.textContent = 'Đang hoàn tất nhận dạng…';
    try { current.recognition.stop(); }
    catch { setIdle(); }
  }

  button.addEventListener('click', () => {
    if (current) { stop(); return; }

    const recognition = new RecognitionClass();
    const session = {recognition, prefix: input.value, stopping: false};
    recognition.lang = 'vi-VN';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (current !== session) return;
      const parts = [];
      for (const result of Array.from(event.results || [])) {
        const value = String(result[0]?.transcript || '').trim();
        if (value) parts.push(value);
      }
      const transcript = parts.join(' ').trim();
      if (!transcript) return;
      const prefix = session.prefix;
      const gap = prefix && !/\s$/.test(prefix) ? ' ' : '';
      const next = (prefix + gap + transcript).slice(0, input.maxLength > 0 ? input.maxLength : Infinity);
      if (input.value === next) return;
      applying = true;
      try {
        input.value = next;
        input.dispatchEvent(new Event('input', {bubbles: true}));
      } finally {
        applying = false;
      }
    };

    recognition.onerror = (event) => {
      if (current !== session) return;
      const messages = {
        'not-allowed': 'Micro bị từ chối quyền. Hãy cấp quyền microphone cho website.',
        'service-not-allowed': 'Trình duyệt không cho phép dịch vụ nhận dạng giọng nói.',
        'audio-capture': 'Không tìm thấy microphone khả dụng.',
        'network': 'Không thể kết nối dịch vụ nhận dạng giọng nói.',
        'no-speech': 'Không nhận được giọng nói. Hãy thử lại.',
        'language-not-supported': 'Trình duyệt không hỗ trợ nhận dạng tiếng Việt.'
      };
      if (event.error !== 'aborted') notify(messages[event.error] || 'Không thể nhận dạng giọng nói. Hãy thử lại.', true);
      setIdle();
    };
    recognition.onend = () => {
      if (current === session) setIdle();
    };

    current = session;
    try {
      // Called synchronously from the tap so mobile browsers can request mic permission.
      recognition.start();
      input.blur(); // Do not raise the on-screen keyboard when tapping the mic.
      button.classList.add('is-listening');
      button.setAttribute('aria-pressed', 'true');
      button.setAttribute('aria-label', 'Dừng nhận dạng giọng nói');
      button.title = 'Dừng nhận dạng giọng nói';
      status.hidden = false;
      status.textContent = 'Đang nghe tiếng Việt…';
    } catch {
      setIdle();
      notify('Không thể bật microphone. Kiểm tra quyền truy cập và thử lại.', true);
    }
  });

  // Manual input wins: a delayed speech event must never overwrite user edits.
  input.addEventListener('input', () => {
    if (!applying && current) cancel();
  });
  // While dictating, Send stops the mic first; the user must review and tap Send again.
  composer.addEventListener('submit', (event) => {
    if (!current) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
    notify('Đã dừng micro. Kiểm tra văn bản rồi nhấn Gửi.', false);
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  window.addEventListener('pagehide', cancel);
  setIdle();
  return {cancel, isListening: () => Boolean(current)};
}
