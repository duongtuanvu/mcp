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

// Filters enhance the static HTML without collecting any student information.
const normalizeExam = (value) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').trim();
const examToolbar = document.querySelector('[data-exam-toolbar]');
if (examToolbar) {
 const search = document.querySelector('#exam-search');
 const category = document.querySelector('#exam-category');
 const cards = [...document.querySelectorAll('[data-exam-card]')];
 const count = document.querySelector('#exam-count');
 const update = () => {
   const terms = normalizeExam(search.value).split(/\s+/).filter(Boolean);
   let shown = 0;
   for (const card of cards) {
     const match = (category.value === 'all' || category.value === card.dataset.category) && terms.every(term => normalizeExam(card.textContent).includes(term));
     card.hidden = !match;
     if (match) shown++;
   }
   count.textContent = shown ? shown + ' kỳ thi phù hợp' : 'Không tìm thấy kỳ thi phù hợp.';
 };
 search.addEventListener('input', update); category.addEventListener('change', update);
 examToolbar.hidden = false; update();
}
const calendarToolbar = document.querySelector('[data-calendar-toolbar]');
if (calendarToolbar) {
 const exam = document.querySelector('#calendar-exam');
 const period = document.querySelector('#calendar-period');
 const events = [...document.querySelectorAll('[data-exam-event]')];
 const count = document.querySelector('#calendar-count');
 const today = () => { const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date()); const val = (k) => parts.find(p=>p.type===k).value; return val('year')+'-'+val('month')+'-'+val('day'); };
 const update = () => {
   let shown = 0; const date = today();
   for (const event of events) {
     const past = event.dataset.end < date;
     const match = (exam.value === 'all' || exam.value === event.dataset.exam) && (period.value === 'all' || (period.value === 'past' ? past : !past));
     event.hidden = !match;
     event.querySelector('[data-event-status]').textContent = past ? 'Đã qua mốc' : 'Chưa qua mốc';
     if (match) shown++;
   }
   count.textContent = shown ? shown + ' mốc lịch phù hợp' : 'Không có mốc phù hợp; hãy xem nguồn chính thức hoặc chọn tất cả.';
 };
 exam.addEventListener('change', update); period.addEventListener('change', update);
 calendarToolbar.hidden = false; update();
}


// Official Fermat lookup: intentionally use a cross-origin frame rather than proxying
// children's personal data through Monster Math. Never infer success from iframe load;
// cross-origin access and frame restrictions are enforced by the browser.
const fermatOpen = document.querySelector('[data-fermat-open]');
const fermatPanel = document.querySelector('[data-fermat-panel]');
if (fermatOpen && fermatPanel) {
  const close = fermatPanel.querySelector('[data-fermat-close]');
  const host = fermatPanel.querySelector('[data-fermat-frame-host]');
  const heading = fermatPanel.querySelector('#fermat-title');
  fermatOpen.hidden = false;
  fermatOpen.addEventListener('click', () => {
    if (!fermatPanel.hidden) {
      heading.focus();
      return;
    }
    const frame = document.createElement('iframe');
    frame.title = 'Biểu mẫu tra cứu thông tin thí sinh chính thức của Fermat Education';
    frame.className = 'fermat-lookup-frame';
    frame.referrerPolicy = 'no-referrer';
    // No top-level navigation, camera, microphone or access from the parent page.
    // Fermat can submit its own form and use its own origin; no URL/user input is interpolated.
    frame.setAttribute('sandbox', 'allow-forms allow-scripts allow-same-origin allow-popups');
    frame.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'");
    frame.src = 'https://olympic.fermat.edu.vn/';
    host.replaceChildren(frame);
    fermatPanel.hidden = false;
    fermatOpen.setAttribute('aria-expanded', 'true');
    heading.focus();
  });
  close.addEventListener('click', () => {
    host.replaceChildren();
    fermatPanel.hidden = true;
    fermatOpen.setAttribute('aria-expanded', 'false');
    fermatOpen.focus();
  });
}
