// Public pages remain readable without JavaScript. No game, camera or account imports.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
const form = document.querySelector('#contact-form');
if (form) {
  const button = form.querySelector('button[type=submit]');
  const status = document.querySelector('#contact-status');
  button.disabled = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;
    const data = new FormData(form);
    button.disabled = true;
    status.dataset.error = 'false';
    status.textContent = 'Đang gửi…';
    try {
      const response = await fetch('/api/contact', {
        method: 'POST', credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), topic: data.get('topic'), message: data.get('message'), website: data.get('website'), consent: data.get('consent') === 'on' })
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw Error(result.error || 'Chưa gửi được liên hệ.');
      form.reset();
      status.textContent = 'Đã gửi liên hệ. Mã tham chiếu: ' + result.id;
    } catch (error) {
      status.dataset.error = 'true';
      status.textContent = 'Không gửi được: ' + (error instanceof Error ? error.message : 'Vui lòng thử lại.');
    } finally {
      button.disabled = false;
    }
  });
}
