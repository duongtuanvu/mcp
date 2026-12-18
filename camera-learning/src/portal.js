// Public pages remain readable without JavaScript. No game, camera or account imports.
import {pageForAds} from './ads/config.mjs';
if(pageForAds(location.pathname)&&!location.search&&!location.hash)void import('./ads/portal-ads.js').then(({startPortalAds})=>startPortalAds()).catch(()=>{});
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



import { lookupPayload, requestLookupViaWorker, formatBirthday } from './fermat-client.mjs';
import fermatSnapshot from '../data/fermat-catalog.json';
import { normalizeCatalog } from './fermat-catalog.mjs';

// Same-origin lookup: the Worker validates and forwards only consented requests.
const fermatOpen = document.querySelector('[data-fermat-open]');
const fermatPanel = document.querySelector('[data-fermat-panel]');
const inlineLookup = fermatPanel?.hasAttribute('data-fermat-inline');
if (fermatPanel && (inlineLookup || fermatOpen)) {
  const form = fermatPanel.querySelector('[data-fermat-form]');
  const exam = form.querySelector('#fermat-exam');
  const submit = form.querySelector('button[type=submit]');
  const status = fermatPanel.querySelector('[data-fermat-status]');
  const result = fermatPanel.querySelector('[data-fermat-result]');
  const heading = fermatPanel.querySelector('#fermat-title');
  const phone = form.querySelector('#fermat-phone');
  const name = form.querySelector('#fermat-name');
  const birth = form.querySelector('#fermat-birth');
  const consent = form.querySelector('#fermat-consent');
  const mode = () => form.querySelector('input[name=mode]:checked').value;
  let pending = null, catalog = [], busy = false, loadingCatalog = false;
  const setStatus = (message) => { status.textContent = message; };
  const resetResult = () => result.replaceChildren();
  const syncMode = () => {
    const byPhone = mode() === 'phone';
    phone.disabled = !byPhone; phone.required = byPhone;
    name.disabled = birth.disabled = byPhone;
    name.required = birth.required = !byPhone;
    form.querySelector('[data-fermat-phone]').hidden = !byPhone;
    form.querySelector('[data-fermat-name]').hidden = byPhone;
    resetResult();
  };
  const abort = () => { pending?.abort(); pending = null; busy = false; loadingCatalog = false; };
  const ready = () => { exam.disabled = !catalog.length || busy; submit.disabled = !catalog.length || busy; };
  const installCatalog = (entries, state, verifiedOn) => {
    catalog=normalizeCatalog(entries);
    const family=location.pathname.includes('/hkimo/')?'HKIMO':'TIMO';
    const matches=catalog.filter(e=>e.name.toUpperCase().includes(family));
    const others=catalog.filter(e=>!matches.includes(e));
    const options=[new Option('Chọn kỳ thi','')];
    for(const [label,items] of [['Kỳ thi '+family,matches],['Các kỳ thi Fermat khác',others]]){
      if(!items.length)continue;
      const group=document.createElement('optgroup');group.label=label;
      for(const e of items)group.append(new Option(e.name,e.id));
      options.push(group);
    }
    exam.replaceChildren(...options);
    const date=typeof verifiedOn==='string' && /^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)?verifiedOn.split('-').reverse().join('/'):'không rõ ngày';
    setStatus(state==='live'
      ? 'Đã tải '+catalog.length+' kỳ thi từ Fermat. Chọn đúng năm thi.'
      : 'Đang dùng '+catalog.length+' kỳ thi dự phòng đã xác nhận ngày '+date+(inlineLookup ? '. Nếu chưa thấy kỳ thi cần tìm, hãy tải lại danh sách sau.' : '. Danh sách tại thời điểm kiểm tra có thể đã thay đổi; hãy mở Fermat nếu không thấy kỳ thi cần tìm.'));
  };
  const load = async () => {
    abort(); catalog=[]; loadingCatalog=true; resetResult();
    exam.replaceChildren(new Option('Đang tải danh sách kỳ thi…',''));
    ready();setStatus('Đang lấy danh sách kỳ thi từ Fermat…');
    const controller=new AbortController();pending=controller;
    const timer=setTimeout(()=>controller.abort(),10000);
    try {
      const response=await fetch('/api/exams/fermat/catalog',{signal:controller.signal,credentials:'omit'});
      const data=await response.json();
      if(pending!==controller)return;
      if(!response.ok || !['live','snapshot'].includes(data.status) || !normalizeCatalog(data.exams).length)throw Error('Danh sách không hợp lệ.');
      installCatalog(data.exams,data.status,data.verifiedOn);
    }catch{
      if(pending!==controller)return;
      installCatalog(fermatSnapshot.exams,'snapshot',fermatSnapshot.verifiedOn);
    }finally{
      clearTimeout(timer);
      if(pending===controller){pending=null;loadingCatalog=false;ready();}
    }
  };
  if (inlineLookup) {
    // Only load the public catalog on entry. A lookup still requires an explicit submission.
    syncMode(); void load();
  } else {
    fermatOpen.hidden=false;
    fermatOpen.addEventListener('click', () => {
      if(!fermatPanel.hidden){heading.focus();return;}
      fermatPanel.hidden=false; fermatOpen.setAttribute('aria-expanded','true'); heading.focus(); syncMode(); void load();
    });
    fermatPanel.querySelector('[data-fermat-close]').addEventListener('click',()=>{
      abort(); catalog=[]; form.reset(); syncMode(); setStatus(''); ready();
      fermatPanel.hidden=true; fermatOpen.setAttribute('aria-expanded','false'); fermatOpen.focus();
    });
  }
  fermatPanel.querySelector('[data-fermat-reload]').addEventListener('click',()=>void load());
  form.querySelectorAll('input[name=mode]').forEach(r=>r.addEventListener('change',()=>{if(!loadingCatalog)abort();syncMode();ready();}));
  exam.addEventListener('change',()=>{if(!loadingCatalog)abort();resetResult();ready();});
  birth.addEventListener('input', () => {
    const before = birth.value;
    const caret = birth.selectionStart ?? before.length;
    const count = before.slice(0, caret).replace(/\D/g, '').length;
    const formatted = formatBirthday(before);
    if (formatted === before) return;
    birth.value = formatted;
    let next = 0, seen = 0;
    while (next < formatted.length && seen < count) {
      if (/\d/.test(formatted[next])) seen++;
      next++;
    }
    birth.setSelectionRange(next, next);
  });
  for(const input of [phone,name,birth,consent]) input.addEventListener('input',()=>{if(!loadingCatalog)abort();resetResult();ready();});
  form.addEventListener('submit',async(event)=>{
    event.preventDefault();
    if(busy || !form.reportValidity() || !catalog.some(e=>e.id===exam.value)) return;
    resetResult();
    let payload;
    try { payload=lookupPayload({exam:exam.value,mode:mode(),phone:phone.value,name:name.value,birthday:birth.value,consent:consent.checked}); }
    catch(error){setStatus(error.message);return;}
    abort(); busy=true;ready();
    const controller=new AbortController();pending=controller;
    const timer=setTimeout(()=>controller.abort(),12000);
    setStatus('Đang gửi yêu cầu đến Fermat…');
    try{
      const parsed=await requestLookupViaWorker(payload,{signal:controller.signal});
      if(pending!==controller)return;
      if(parsed.status==='ambiguous'){setStatus(inlineLookup ? 'Thông tin chưa khớp với một thí sinh duy nhất. Hãy kiểm tra họ tên và ngày sinh.' : 'Có nhiều thông tin thí sinh hoặc thông tin không khớp. Hãy tra cứu bằng họ tên và ngày sinh hoặc mở Fermat.');return;}
      if(parsed.status!=='ok'){setStatus(inlineLookup ? 'Chưa đọc được kết quả. Hãy kiểm tra kỳ thi đã chọn và thử lại sau.' : 'Chưa nhận được kết quả theo định dạng Fermat đã xác nhận. Hãy kiểm tra trực tiếp trên Fermat.');return;}
      const title=document.createElement('h3');title.textContent='Kết quả từ Fermat';
      const cards=document.createElement('div');cards.className='fermat-results';
      for(const [index,record] of parsed.records.entries()){
        const card=document.createElement('article');card.className='portal-card fermat-record';
        const heading=document.createElement('h4');heading.textContent=record.round;
        const badge=document.createElement('p');badge.className='fermat-record-status';badge.dataset.status=record.status;
        badge.textContent=record.status==='scored'?'Đã có điểm':'Chưa có kết quả';
        const list=document.createElement('dl');
        for(const field of record.fields){if(field.label==='Vòng thi')continue;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=field.label;dd.textContent=field.value;list.append(dt,dd);}
        const source=document.createElement('a');source.href='https://olympic.fermat.edu.vn/';source.target='_blank';source.rel='noopener noreferrer';source.referrerPolicy='no-referrer';source.textContent='Xem thẻ dự thi và thông tin đầy đủ trên Fermat';
        card.append(heading,badge,list,source);cards.append(card);
      }
      result.replaceChildren(title,cards);
      setStatus('Đã nhận '+parsed.records.length+' bản ghi từ Fermat. Các bản ghi cùng vòng được giữ riêng theo nguồn.');
    }catch(error){
      if(pending!==controller)return;
      const message=error instanceof Error ? error.message : '';
      if (inlineLookup) {
        setStatus(message.startsWith('Quá nhiều yêu cầu.') ? 'Quá nhiều yêu cầu. Hãy đợi một lúc rồi thử lại.' : 'Tạm thời chưa tra cứu được kết quả. Hãy thử lại sau.');
        return;
      }
      setStatus(message.startsWith('Tra cứu nội bộ chưa khả dụng.') || message.startsWith('Quá nhiều yêu cầu.') || message.startsWith('Lỗi tra cứu: ') ? message : 'Không đọc được phản hồi từ Fermat. Hãy tra cứu trực tiếp trên Fermat.');
    }finally{clearTimeout(timer);if(pending===controller){pending=null;busy=false;ready();}}
  });
}

// Native details navigation works without JS; enhancements close menus predictably.
const mobileMenu = document.querySelector('#portal-mobile-menu');
document.querySelectorAll('[data-more-menu]').forEach(link => link.addEventListener('click', event => {
 event.preventDefault();
 if (mobileMenu) { mobileMenu.open = !mobileMenu.open; mobileMenu.scrollIntoView({block:'start'}); mobileMenu.querySelector('summary').focus(); }
}));
const navGroups = [...document.querySelectorAll('.nav-group')];
navGroups.forEach(group => group.addEventListener('toggle', () => {
 if (group.open) navGroups.filter(other => other !== group).forEach(other => { other.open=false; });
}));
document.addEventListener('keydown', event => {
 if(event.key!=='Escape')return;
 const open=[...navGroups,mobileMenu].find(group=>group?.open&&group.contains(document.activeElement));
 if(open){open.open=false;open.querySelector('summary').focus();}
});
document.addEventListener('click',event=>navGroups.forEach(group=>{if(!group.contains(event.target))group.open=false;}));
