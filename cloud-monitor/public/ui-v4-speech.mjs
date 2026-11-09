// Browser speech recognition only writes a draft; it never sends an Agent job.
// iOS Safari permission prompts may temporarily hide the document: do not
// abort a pending recognition during that native permission transition.
export function setupSpeechInput({
  button, input, status, composer, notify = () => {},
  RecognitionClass = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition,
  isAppleMobile = /iPad|iPhone|iPod/.test(globalThis.navigator?.userAgent || '') ||
    (/Macintosh/.test(globalThis.navigator?.userAgent || '') && (globalThis.navigator?.maxTouchPoints || 0) > 1)
}) {
  if (!RecognitionClass) {
    button.disabled = true;
    button.title = 'Trình duyệt này chưa hỗ trợ nhập bằng giọng nói';
    button.setAttribute('aria-label', button.title);
    status.hidden = false;
    status.textContent = 'Trình duyệt chưa hỗ trợ nhận giọng nói. Có thể dùng chức năng đọc chính tả trên bàn phím.';
    status.dataset.state = 'error';
    return {cancel() {}, isListening: () => false};
  }

  let current = null;
  let applying = false;
  let statusTimer = null;

  function clearStatusTimer() {
    if (statusTimer !== null) clearTimeout(statusTimer);
    statusTimer = null;
  }
  function autoHideStatus(delayMs) {
    clearStatusTimer();
    statusTimer = setTimeout(() => {
      statusTimer = null;
      if (!current) hideStatus();
    }, delayMs);
    statusTimer?.unref?.(); // Keep Node test runners from waiting on UI feedback.
  }
  function showStatus(message, state = 'listening') {
    clearStatusTimer();
    status.textContent = message;
    status.hidden = false;
    status.dataset.state = state;
  }

  function setIdle() {
    current = null;
    button.disabled = false;
    button.classList.remove('is-listening');
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Nhập bằng giọng nói');
    button.title = 'Nhập bằng giọng nói';
  }

  function hideStatus() {
    clearStatusTimer();
    status.textContent = '';
    status.hidden = true;
    delete status.dataset.state;
  }

  // A UI reset alone does not release Safari's native microphone session.
  // Release the recognizer once, then ignore any late callbacks from it.
  function release(session) {
    if (session.released) return;
    session.released = true;
    if (session.finishTimer) clearTimeout(session.finishTimer);
    if (session.maxTimer) clearTimeout(session.maxTimer);
    const recognition = session.recognition;
    recognition.onstart = null;
    recognition.onaudiostart = null;
    recognition.onspeechstart = null;
    recognition.onspeechend = null;
    recognition.onaudioend = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try { recognition.abort(); } catch { /* Recognizer is already closed. */ }
  }

  function finish(session) {
    if (current !== session) return;
    setIdle();
    release(session);
    if (session.error) return;
    if (session.hasText) {
      showStatus('Đã nhận giọng nói. Kiểm tra và sửa văn bản trước khi gửi.', 'complete');
      autoHideStatus(2800);
    } else if (!session.cancelled) {
      showStatus('Safari/trình duyệt đã dừng micro nhưng chưa nhận được chữ. Thử lại hoặc dùng đọc chính tả trên bàn phím.', 'error');
      autoHideStatus(6500);
    } else hideStatus();
  }

  function cancel() {
    const session = current;
    if (!session) return;
    session.cancelled = true;
    setIdle();
    hideStatus();
    release(session);
  }

  function stop() {
    const session = current;
    if (!session || session.stopping) return;
    session.stopping = true;
    button.disabled = true;
    showStatus('Đang hoàn tất nhận dạng…', 'processing');
    try {
      session.recognition.stop();
      // Safari can omit onend: force abort + release after finalization grace.
      if (current === session) {
        session.finishTimer = setTimeout(() => finish(session), 2500);
        session.finishTimer?.unref?.();
      }
    } catch {
      finish(session);
    }
  }

  button.addEventListener('click', () => {
    if (current) { stop(); return; }

    // Create the engine only during a direct tap for iOS user activation.
    let recognition;
    try { recognition = new RecognitionClass(); }
    catch {
      showStatus('Không thể khởi tạo nhận dạng giọng nói trên trình duyệt này.', 'error');
      return;
    }
    const session = {
      recognition, prefix: input.value, started: false,
      stopping: false, cancelled: false, error: false, hasText: false,
      finishTimer: null, maxTimer: null, released: false
    };
    recognition.lang = 'vi-VN';
    recognition.interimResults = true;
    // iOS Safari is more reliable with a short utterance per tap.
    recognition.continuous = !isAppleMobile;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (current !== session) return;
      session.started = true;
      // Bound the microphone lifetime even if Safari never emits an end event.
      if (isAppleMobile && !session.maxTimer) {
        session.maxTimer = setTimeout(() => stop(), 45000);
        session.maxTimer?.unref?.();
      }
      showStatus('Micro đang nghe tiếng Việt… Nói xong bấm micro để dừng.', 'listening');
    };
    recognition.onaudiostart = () => {
      if (current !== session) return;
      session.started = true;
      showStatus('Đã kết nối microphone. Đang nghe…', 'listening');
    };
    recognition.onspeechstart = () => {
      if (current === session) showStatus('Đang nhận dạng lời nói…', 'listening');
    };
    // A short Safari dictation should finalize when the user stops speaking.
    // stop() flushes final text; release() aborts the native audio session later.
    recognition.onspeechend = () => {
      if (isAppleMobile && current === session) stop();
    };
    recognition.onresult = (event) => {
      if (current !== session) return;
      const parts = [];
      for (const result of Array.from(event.results || [])) {
        const value = String(result[0]?.transcript || '').trim();
        if (value) parts.push(value);
      }
      const transcript = parts.join(' ').trim();
      if (!transcript) return;
      session.hasText = true;
      const prefix = session.prefix;
      const gap = prefix && !/\s$/.test(prefix) ? ' ' : '';
      const next = (prefix + gap + transcript).slice(0, input.maxLength > 0 ? input.maxLength : Infinity);
      if (input.value !== next) {
        applying = true;
        try {
          input.value = next;
          input.dispatchEvent(new Event('input', {bubbles: true}));
        } finally { applying = false; }
      }
      showStatus('Đã nhận lời nói. Có thể dừng micro và sửa văn bản.', 'listening');
      if (isAppleMobile && Array.from(event.results || []).some(result => result.isFinal === true))
        stop();
    };

    recognition.onerror = (event) => {
      if (current !== session) return;
      session.error = true;
      const messages = {
        'not-allowed': 'Micro hoặc quyền nhận dạng giọng nói bị từ chối. Hãy kiểm tra quyền của Safari.',
        'service-not-allowed': 'Safari không cho phép dịch vụ nhận dạng giọng nói.',
        'audio-capture': 'Không tìm thấy microphone khả dụng.',
        'network': 'Dịch vụ nhận dạng giọng nói không kết nối được mạng.',
        'no-speech': 'Không nhận được giọng nói. Hãy thử lại.',
        'language-not-supported': 'Trình duyệt không hỗ trợ nhận dạng tiếng Việt.',
        'aborted': 'Safari đã ngắt nhận dạng giọng nói (aborted). Hãy thử lại; nếu vẫn lỗi, có thể dùng tính năng đọc chính tả trên bàn phím iPhone.'
      };
      const message = messages[event.error] || 'Không thể nhận dạng giọng nói (' + String(event.error || 'unknown') + ').';
      setIdle();
      release(session);
      // Explicit cancel has already cleared current; a spontaneous abort is real.
      showStatus(message, 'error');
      autoHideStatus(6500);
      notify(message, true);
    };
    recognition.onend = () => finish(session);

    current = session;
    hideStatus();
    // Dismiss the keyboard BEFORE starting the microphone, not while its
    // audio session is starting (which can interrupt recognition on iOS).
    input.blur();
    try {
      recognition.start();
      if (current !== session) return; // Synchronous Safari failure/end.
      button.classList.add('is-listening');
      button.setAttribute('aria-pressed', 'true');
      button.setAttribute('aria-label', 'Dừng nhận dạng giọng nói');
      button.title = 'Dừng nhận dạng giọng nói';
      showStatus('Đang bật micro… Nếu Safari hỏi quyền, hãy chọn Cho phép.', 'starting');
    } catch {
      setIdle();
      release(session);
      showStatus('Không thể bật micro. Kiểm tra quyền Safari và thử lại.', 'error');
      autoHideStatus(6500);
    }
  });

  // User typing overrides uncommitted recognition. Never clobber edits.
  input.addEventListener('input', () => {
    if (!applying && current) cancel();
    if (!applying && !current) hideStatus();
  });

  // While dictating, Send only stops speech. A second deliberate tap sends.
  composer.addEventListener('submit', (event) => {
    if (!current) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
    notify('Đã dừng micro. Kiểm tra văn bản rồi nhấn Gửi.', false);
  }, true);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !current) return;
    // iOS permission UI and speech service transiently obscure the page.
    // pagehide still cancels when the user actually leaves the app.
    if (isAppleMobile || !current.started) return;
    cancel();
  });
  window.addEventListener('pagehide', cancel);
  setIdle();
  hideStatus();
  return {cancel, isListening: () => Boolean(current)};
}
