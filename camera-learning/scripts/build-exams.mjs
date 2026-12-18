import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { applyPortalShell } from './portal-shell.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const data = JSON.parse(await readFile(resolve(root,'data/exams.json'),'utf8'));
const template = await readFile(resolve(root,'index.html'),'utf8');
function renderExamPages(template,data){
 const escape=(s)=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const origin="https://hoc.linhsumi.io.vn",root="/tra-cuu-diem-thi/",calendar="/lich-thi/";
 const categories={math:"Toán quốc tế",online:"Sân chơi trực tuyến",language:"Tiếng Việt"};
 const kind={direct:"Trang kết quả",portal:"Cổng ban tổ chức",account:"Cần tài khoản kỳ thi"};
 const date=(s)=>s.split("-").reverse().join("/");
 const dateLabel=(event)=>event.precision==="month"?"Tháng "+event.start.slice(5,7)+"/"+event.start.slice(0,4):date(event.start)+(event.end&&event.end!==event.start?" – "+date(event.end):"");
 const internal=(href,text,cls="")=>`<a${cls?' class="'+cls+'"':''} href="${escape(href)}">${escape(text)}</a>`;
 const external=(href,text,cls="")=>`<a${cls?' class="'+cls+'"':''} href="${escape(href)}" rel="noopener noreferrer" referrerpolicy="no-referrer" target="_blank">${escape(text)} <span aria-hidden="true">↗</span><span class="sr-only"> (mở tab mới)</span></a>`;
 const sourceNotice=(verifiedOn)=>`<p class="exam-note">Nguồn được kiểm tra ngày ${date(verifiedOn)}. Monster Math là cổng hướng dẫn độc lập, không phải đơn vị tổ chức. Lịch và điều kiện có thể thay đổi; hãy xác nhận tại nguồn trước khi đăng ký hoặc dự thi.</p>`;
 const notice=sourceNotice(data.verifiedOn);
 const privacy='<p class="exam-note">Monster Math không yêu cầu hoặc lưu tên, ngày sinh, số báo danh, mật khẩu hay điểm thi của trẻ. Chỉ cung cấp thông tin cần thiết trên đúng website của ban tổ chức.</p>';
 function page(path,title,desc,body){
  const heading=escape(title),description=escape(desc);
  let out=template.replace(/<title>[^<]*<\/title>/,()=>`<title>${heading}</title>`).replace(/(<meta name="description" content=")[^"]*(")/,(_,a,b)=>a+description+b).replace(/(<meta property="og:title" content=")[^"]*(")/,(_,a,b)=>a+heading+b).replace(/(<meta property="og:description" content=")[^"]*(")/,(_,a,b)=>a+description+b).replace(/(<link rel="canonical" href=")[^"]*(")/,(_,a,b)=>a+origin+path+b).replace(/(<meta property="og:url" content=")[^"]*(")/,(_,a,b)=>a+origin+path+b).replace('href="/" aria-current="page"','href="/"');
  if (path === root + 'ioe/') out = out.replace('</head>', '<meta name="referrer" content="no-referrer">\n</head>');
  const active=path===calendar?calendar:root;
  out=out.replace('href="'+active+'"','href="'+active+'" aria-current="'+(path===active?'page':'true')+'"');
  const marker='<main id="main" class="portal-wrap">';
  if(!out.includes(marker)||!out.includes("</main>"))throw Error("Missing template main");
  return out.slice(0,out.indexOf(marker)+marker.length)+"\n"+body+"\n"+out.slice(out.indexOf("</main>"));
 }
 const card=(e)=>`<article class="portal-card exam-card" data-exam-card data-category="${e.category}"><p class="exam-tag">${categories[e.category]}</p><h3>${internal(root+e.id+"/",e.name)}</h3><p>${escape(e.full)}</p><p class="exam-meta">${kind[e.kind]} · ${escape(e.organizer)}</p><div class="actions">${internal(root+e.id+"/","Hướng dẫn tra cứu","cta secondary")}</div></article>`;
 const fermatOrigin="https://olympic.fermat.edu.vn/";
 const supportsFermat=(e)=>['timo','hkimo'].includes(e.id)&&e.lookup===fermatOrigin;
 const fermatPanel = `<section class="portal-section fermat-panel" id="fermat-lookup" data-fermat-panel data-fermat-inline aria-labelledby="fermat-title"><div class="fermat-panel-header"><div><p class="exam-tag">Nguồn trực tiếp · Fermat Education</p><h2 id="fermat-title" tabindex="-1">Thông tin tra cứu</h2><p>Chọn kỳ thi và nhập thông tin của con. Monster Math chỉ gửi yêu cầu đến Fermat khi bạn đồng ý và không lưu thông tin hay kết quả.</p></div></div><p class="exam-note" data-fermat-status role="status" aria-live="polite"></p><form data-fermat-form method="post" action="/api/exams/fermat/lookup" autocomplete="off"><label for="fermat-exam">Chọn kỳ thi / vòng thi</label><select id="fermat-exam" required disabled><option value="">Đang tải danh sách kỳ thi…</option></select><fieldset class="fermat-method"><legend>Hình thức tra cứu</legend><label><input type="radio" name="mode" value="phone" checked /> Số điện thoại đăng ký</label><label><input type="radio" name="mode" value="name" /> Họ tên và ngày sinh</label></fieldset><div data-fermat-phone><label for="fermat-phone">Số điện thoại đăng ký</label><input id="fermat-phone" type="tel" inputmode="tel" maxlength="15" required /></div><div data-fermat-name hidden><label for="fermat-name">Họ và tên thí sinh</label><input id="fermat-name" type="text" maxlength="120" disabled /><label for="fermat-birth">Ngày sinh (dd/mm/yyyy)</label><input id="fermat-birth" type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/YYYY" aria-describedby="fermat-birth-help" disabled /><small id="fermat-birth-help">Nhập 8 chữ số, dấu / tự động xuất hiện.</small></div><label class="consent"><input id="fermat-consent" type="checkbox" required /> Tôi là phụ huynh/người giám hộ có quyền tra cứu và đồng ý để Monster Math chuyển thông tin này đến Fermat.</label><div class="actions"><button type="submit" class="cta" disabled>Tra cứu</button><button type="button" class="cta secondary" data-fermat-reload>Tải lại danh sách kỳ thi</button></div></form><div data-fermat-result aria-live="polite"></div><noscript><p class="exam-note">Hãy bật JavaScript để tra cứu kết quả tại đây.</p></noscript></section>`;
 const lookupActions=(e)=>`<div class="actions">${external(e.lookup,e.kind==="direct"?"Mở trang kết quả":e.kind==="account"?"Mở hệ thống kỳ thi":"Mở cổng ban tổ chức","cta")}</div>`;
 // Separate navigation-only IOE picker: native buttons choose the official destination.
 // No identifiers, login, JavaScript or lookup request on Monster Math.
 const ioePanel=(e)=>`<section class="portal-section portal-card" aria-labelledby="ioe-lookup-title"><p class="exam-tag">Cổng chính thức · ioe.vn</p><h2 id="ioe-lookup-title">Bạn muốn xem kết quả nào?</h2>
<form data-ioe-form aria-labelledby="ioe-lookup-title" action="${escape(e.lookup)}" method="get" rel="noreferrer"><div class="actions">
<button type="submit" class="cta">Điểm vòng thi</button>
<button type="submit" class="cta secondary" formaction="${escape(e.honors)}">Vinh danh</button>
</div></form><p>Chọn <strong>Điểm vòng thi</strong> để mở bảng xếp hạng vòng thi chính thức, hoặc <strong>Vinh danh</strong> để xem danh sách được tuyên dương.</p><p class="exam-note">${escape(e.guide)} Không cần nhập thông tin học sinh trên Monster Math.</p></section>`;
 const lookupHeading = (e) => (supportsFermat(e) || e.id === 'ioe')
  ? `<section class="page-intro"><h1>Tra cứu điểm thi ${escape(e.name)}</h1></section>`
  : intro('Tra cứu điểm thi '+e.name, e.full+' – '+e.description);
 const lookupSection = (e) => {
  if (supportsFermat(e)) return fermatPanel;
  if (e.id === 'ioe') return ioePanel(e);
  return `<section class="portal-section contact-layout"><article class="portal-card"><p class="exam-tag">${categories[e.category]} · ${kind[e.kind]}</p><h2>Xem kết quả ở đâu?</h2><p>${escape(e.guide)}</p>${lookupActions(e)}${privacy}</article><aside class="portal-card"><h2>Thông tin kỳ thi</h2><p>${escape(e.description)}</p><p><strong>Nguồn:</strong> ${external(e.source,e.organizer)}</p><p class="exam-meta">Kiểm tra ngày ${date(data.verifiedOn)}</p></aside></section>`;
 };
 const eventRow=(e,event)=>`<article class="portal-card exam-event" data-exam-event data-exam="${e.id}" data-end="${event.end||event.start}"><div><p class="exam-tag">${escape(dateLabel(event))}</p><h3>${internal(root+e.id+"/",e.name)} · ${escape(event.name)}</h3><p>${escape(event.season)} · ${event.status==="tentative"?"Dự kiến":"Theo thông báo nguồn"}${event.precision==="month"?" · Chưa có ngày cụ thể tại đây":""}</p></div><div class="exam-event-links">${external(event.source,"Xem thông báo")} <span data-event-status></span></div></article>`;
 const allEvents=data.exams.flatMap(e=>e.events.map(event=>({e,event}))).sort((a,b)=>a.event.start.localeCompare(b.event.start));
 const upcomingOptions='<option value="all">Tất cả kỳ thi</option>'+data.exams.map(e=>`<option value="${e.id}">${escape(e.name)}</option>`).join("");
 const intro=(heading,desc)=>`<section class="page-intro"><p class="portal-eyebrow">Tiện ích phụ huynh</p><h1>${escape(heading)}</h1><p class="lead">${escape(desc)}</p></section>`;
 const outputs={};
 outputs["tra-cuu-diem-thi/index.html"]=page(root,"Tra cứu điểm thi TIMO, IKMC, IMAS và các kỳ thi – Monster Math","Tìm hướng dẫn xem điểm, kết quả và số báo danh từ cổng chính thức của các kỳ thi toán và sân chơi tiểu học.",intro("Tra cứu điểm thi","Tìm kỳ thi của con, xem hướng dẫn và mở cổng kết quả từ đơn vị tổ chức.")+`<section class="portal-section"><div class="exam-toolbar" data-exam-toolbar hidden><div><label for="exam-search">Tìm tên kỳ thi</label><input id="exam-search" type="search" placeholder="Ví dụ: Kangaroo, TIMO, IMAS" autocomplete="off" /></div><div><label for="exam-category">Nhóm kỳ thi</label><select id="exam-category"><option value="all">Tất cả</option>${Object.entries(categories).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></div><p id="exam-count" role="status"></p></div><div class="card-grid exam-grid">${data.exams.map(card).join("\n")}</div>${privacy}${notice}<div class="actions">${internal(calendar,"Xem lịch thi","cta")}${internal("/choi/","Chơi và luyện tập bằng camera","cta secondary")}</div></section>`);
 outputs["lich-thi/index.html"]=page(calendar,"Lịch thi toán quốc tế và sân chơi học tập – Monster Math","Lịch thi TIMO, IMAS, AMC 8, Violympic và các kỳ thi khác, kèm nguồn và ngày kiểm tra.",intro("Lịch thi và đăng ký","Theo dõi các mốc đã có nguồn, phân biệt ngày công bố và ngày dự kiến.")+`<section class="portal-section"><div class="exam-toolbar" data-calendar-toolbar hidden><div><label for="calendar-exam">Kỳ thi</label><select id="calendar-exam">${upcomingOptions}</select></div><div><label for="calendar-period">Thời gian</label><select id="calendar-period"><option value="upcoming">Sắp tới / đang diễn ra</option><option value="all">Tất cả mốc đã ghi nhận</option><option value="past">Đã qua</option></select></div><p id="calendar-count" role="status"></p></div><div class="exam-events">${allEvents.map(({e,event})=>eventRow(e,event)).join("\n")}</div>${notice}</section><section class="portal-section"><h2>Kỳ thi chưa có mốc lịch được xác minh</h2><div class="card-grid exam-grid">${data.exams.filter(e=>!e.events.length).map(card).join("\n")}</div><p class="exam-note">Chưa có mốc lịch mới trong danh mục Monster Math không có nghĩa là ban tổ chức chưa công bố. Hãy kiểm tra cổng chính thức.</p></section>`);
 for(const e of data.exams){const path=root+e.id+"/";outputs[path.slice(1)+"index.html"]=page(path,`Tra cứu điểm thi ${e.name} – Monster Math`,`Hướng dẫn xem kết quả ${e.name}, cổng ${e.organizer} và lịch thi có nguồn kiểm chứng.`, `<nav class="exam-breadcrumb" aria-label="Đường dẫn">${internal("/","Trang chủ")} <span aria-hidden="true">/</span> ${internal(root,"Tra cứu điểm thi")} <span aria-hidden="true">/</span> <span>${escape(e.name)}</span></nav>`+lookupHeading(e)+lookupSection(e)+`<section class="portal-section"><h2>Lịch thi ${escape(e.name)}</h2>${e.events.length?'<div class="exam-events">'+e.events.slice().sort((a,b)=>a.start.localeCompare(b.start)).map(event=>eventRow(e,event)).join("")+'</div>':'<p class="exam-note">Chưa có mốc lịch mới được Monster Math xác minh. Hãy xem thông báo trực tiếp của ban tổ chức.</p>'}${sourceNotice(e.verifiedOn || data.verifiedOn)}<div class="actions">${internal(calendar,"Xem tất cả lịch thi","cta secondary")}${internal(root,"Tra cứu kỳ thi khác","cta secondary")}</div></section><section class="portal-section parent-band"><h2>Học qua vận động cùng Monster Math</h2><p>Luyện tập kiến thức lớp 1–5 bằng game và cử chỉ camera. Đây là luyện tập chung, không phải đề thi chính thức hoặc khóa luyện chuyên biệt của ${escape(e.name)}.</p>${internal("/choi/","Chơi thử miễn phí","cta")}</section>`);}
 return outputs;
}
function renderPracticePages(template){
 const origin='https://hoc.linhsumi.io.vn';
 const grades=Array.from({length:5},(_,i)=>i+1);
 const controls=(g,mode)=>`<section class="portal-section practice-app" data-practice="${mode}">
<div class="portal-card practice-controls"><div class="practice-control-heading"><h2>${mode==='library'?'Con muốn ôn phần nào?':'Một đề ôn vừa sức'}</h2>${mode==='create'?'<span class="practice-step">1. Thiết lập · 2. Xem đề</span>':''}</div>
<div class="practice-fields">
<div class="practice-field-grade"><label for="practice-grade">Lớp</label><select id="practice-grade">${grades.map(x=>`<option value="${x}"${x===g?' selected':''}>Lớp ${x}</option>`).join('')}</select></div>
<div class="practice-field-subject"><label for="practice-subject">Môn học</label><select id="practice-subject"><option value="0">Toán</option><option value="1">Tiếng Anh</option><option value="2">Toán tiếng Anh</option><option value="3">Tiếng Việt</option></select></div>
<div><label for="practice-level">Mức độ</label><select id="practice-level"><option value="medium">Vừa sức</option><option value="hard">Nâng cao</option><option value="very-hard">Thử thách</option></select></div>
<div><label for="practice-topic">Chủ đề</label><select id="practice-topic" disabled><option value="">Tất cả chủ đề</option></select></div>
${mode==='create'?'<div class="practice-field-count"><label for="practice-count">Số câu</label><select id="practice-count"><option>5</option><option selected>10</option><option>15</option><option>20</option><option>30</option><option>40</option><option>50</option></select></div>':''}</div>
<p data-practice-status role="status" class="practice-status">Đang tải bộ câu hỏi…</p>
${mode==='create'?'<aside class="practice-summary" data-practice-summary></aside><div class="actions"><button class="cta" type="button" data-practice-generate disabled>Tạo đề</button></div><p class="exam-meta">Làm trực tuyến hoặc tải PDF A4.</p>':''}
<noscript><p>Cần bật JavaScript để xem bài tập.</p></noscript></div>
<div data-practice-output class="practice-output" tabindex="-1"></div>
<div class="actions practice-actions" data-practice-actions hidden>${mode==='library'?'<button type="button" class="cta secondary" data-practice-prev>Trang trước</button><span data-practice-page></span><button type="button" class="cta secondary" data-practice-next>Trang sau</button><a class="cta" data-practice-create href="/tao-de-thi/">Tạo đề từ chủ đề này</a>':'<button type="button" class="cta" data-practice-start>Làm trực tuyến</button><button type="button" class="cta" data-practice-submit hidden>Nộp bài</button><button type="button" class="cta secondary" data-practice-edit>Sửa thiết lập</button><div class="practice-export"><button type="button" class="cta secondary" data-practice-print>In / lưu PDF</button><button type="button" class="cta secondary" data-practice-pdf>Tải PDF A4</button><label class="practice-check"><input type="checkbox" data-practice-key checked /> Kèm đáp án và lời giải khi tải PDF</label></div>'}</div>
<p data-practice-result class="practice-result" role="status" aria-live="polite"></p></section>`;
 const note='<p class="exam-note">Bài luyện tập từ ngân hàng Monster Math hiện có, chưa được giáo viên kiểm định toàn bộ. Không phải đề thi chính thức của các kỳ thi quốc tế. Không cần đăng nhập; bài làm không lưu vào hồ sơ.</p>';
 const intro=(title,desc)=>`<section class="page-intro"><p class="portal-eyebrow">Luyện tập miễn phí · Lớp 1–5</p><h1>${title}</h1><p class="lead">${desc}</p></section>`;
 function page(path,title,desc,body){
  let h=template.replace(/<title>[^<]*<\/title>/,`<title>${title}</title>`).replace(/(<meta name="description" content=")[^"]*(")/,(_,a,b)=>a+desc+b).replace(/(<meta property="og:title" content=")[^"]*(")/,(_,a,b)=>a+title+b).replace(/(<meta property="og:description" content=")[^"]*(")/,(_,a,b)=>a+desc+b).replace(/(<link rel="canonical" href=")[^"]*(")/,(_,a,b)=>a+origin+path+b).replace(/(<meta property="og:url" content=")[^"]*(")/,(_,a,b)=>a+origin+path+b).replace('href="/" aria-current="page"','href="/"');
  const active=path==='/tao-de-thi/'?path:'/kho-bai-tap/';
  h=h.replace('href="'+active+'"','href="'+active+'" aria-current="'+(path===active?'page':'true')+'"').replace('<script type="module" src="/src/portal.js"></script>','<script type="module" src="/src/portal.js"></script>\n  <script type="module" src="/src/practice.js"></script>');
  const marker='<main id="main" class="portal-wrap">';
  if(!h.includes(marker))throw Error('Missing template');
  return h.slice(0,h.indexOf(marker)+marker.length)+'\n'+body+'\n'+h.slice(h.indexOf('</main>'));
 }
 const out={};
 out['kho-bai-tap/index.html']=page('/kho-bai-tap/','Kho bài tập tiểu học lớp 1–5 có đáp án – Monster Math','Bài tập Toán, Tiếng Anh, Toán tiếng Anh và Tiếng Việt theo lớp, chủ đề và độ khó.',intro('Kho bài tập','Chọn chủ đề, luyện từng câu, hiểu từng lời giải.')+controls(3,'library')+`<nav class="practice-grade-links" aria-label="Bài tập theo lớp">${grades.map(g=>`<a href="/kho-bai-tap/lop-${g}/">Bài tập lớp ${g}</a>`).join('')}</nav>`+note);
 for(const g of grades){const p=`/kho-bai-tap/lop-${g}/`;out[p.slice(1)+'index.html']=page(p,`Bài tập lớp ${g} có đáp án – Monster Math`,`Bài luyện tập lớp ${g} theo môn, chủ đề và độ khó, có lời giải.`,intro(`Bài tập lớp ${g}`,`Luyện tập lớp ${g} theo môn và mức độ phù hợp.`)+'<p><a href="/kho-bai-tap/">← Xem tất cả các lớp</a></p>'+controls(g,'library')+note);}
 out['tao-de-thi/index.html']=page('/tao-de-thi/','Tạo đề luyện tập tiểu học và tải PDF A4 – Monster Math','Tạo đề ngẫu nhiên 5–50 câu, chấm điểm trực tuyến hoặc tải PDF A4 có đáp án.',intro('Tạo đề luyện tập','Một buổi ôn tập phù hợp với con. Làm trực tuyến hoặc tải PDF.')+controls(3,'create')+note);
 return out;
}
const outputs = {...renderExamPages(template,data), ...renderPracticePages(template)};
for (const path of ['index.html','404.html','gioi-thieu/index.html','huong-dan/index.html','lien-he/index.html','bao-mat/index.html','danh-gia-nang-luc/index.html','lop-hoc/index.html','goi-hoc/index.html']) outputs[path] = await readFile(resolve(root,path),'utf8');
for (const path of Object.keys(outputs)) outputs[path] = applyPortalShell(outputs[path], '/'+path.replace(/index\.html$/,''));
const origin = 'https://hoc.linhsumi.io.vn';
const urls = ['/', '/gioi-thieu/', '/huong-dan/', '/lien-he/', '/bao-mat/', '/danh-gia-nang-luc/', '/lop-hoc/', '/goi-hoc/', ...Object.keys(outputs).filter(path=>path!=='404.html').map(path=>'/'+path.replace(/index\.html$/,''))];
outputs['public/sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...new Set(urls)].map(path=>'  <url><loc>'+origin+path+'</loc></url>').join('\n')+'\n</urlset>\n';
for (const [path, content] of Object.entries(outputs)) {
 const target = resolve(root,path);
 if (process.argv.includes('--check')) {
   if (await readFile(target,'utf8') !== content) throw Error('Stale generated page: '+path+'; run npm run exams:build');
 } else { await mkdir(dirname(target),{recursive:true}); await writeFile(target,content,'utf8'); }
}
console.log('Exam pages '+(process.argv.includes('--check')?'verified':'generated')+': '+Object.keys(outputs).length);
