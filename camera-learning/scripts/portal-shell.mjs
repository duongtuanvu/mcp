/** Shared, crawlable navigation for every public page. */
const groups = [
  ['Học & chơi', [['/choi/', 'Chơi bằng camera'], ['/huong-dan/', 'Hướng dẫn chơi']]],
  ['Bài tập', [['/kho-bai-tap/', 'Kho bài tập'], ['/tao-de-thi/', 'Tạo đề luyện tập'], ['/danh-gia-nang-luc/', 'Đánh giá năng lực']]],
  ['Kỳ thi', [['/tra-cuu-diem-thi/', 'Tra cứu điểm thi'], ['/lich-thi/', 'Lịch thi']]],
  ['Phụ huynh', [['/choi/', 'Hồ sơ và báo cáo'], ['/lop-hoc/', 'Lớp học'], ['/goi-hoc/', 'Học miễn phí'], ['/gioi-thieu/', 'Giới thiệu'], ['/lien-he/', 'Liên hệ']]],
];
export function portalIcon(name) {
  const paths = {
    home:'<path d="m3 10 9-7 9 7v10H15v-7H9v7H3Z"/>',
    book:'<path d="M12 5v16M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-3-2-6-2-10 1Z"/>',
    play:'<rect x="2" y="6" width="20" height="14" rx="6"/><path d="M6 13h6m-3-3v6m7-4h.01M19 15h.01"/>',
    grid:'<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/>',
    camera:'<path d="m8 5 2-2h4l2 2h5v15H3V5Z"/><circle cx="12" cy="12" r="4"/>',
    pencil:'<path d="m4 16 12-12 4 4L8 20H4Zm9-9 4 4M4 16l4 4"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
}
export function applyPortalShell(html, path) {
  const link=(href,label)=>`<a href="${href}"${path===href?' aria-current="page"':''}>${label}</a>`;
  const nav=groups.map(([title,links])=>`<details class="nav-group"><summary>${title}</summary><div class="nav-dropdown">${links.map(([href,label])=>link(href,label)).join('')}</div></details>`).join('');
  const header=`<header class="portal-header"><div class="portal-wrap nav-wrap"><a class="portal-brand" href="/" aria-label="Monster Math – Trang chủ"><span class="portal-brand-mark" aria-hidden="true">M</span>Monster Math</a><nav class="portal-desktop-nav" aria-label="Điều hướng chính">${nav}</nav><a class="cta header-play" href="/choi/">Chơi thử</a><details class="portal-mobile-menu" id="portal-mobile-menu"><summary aria-label="Mở menu"><span aria-hidden="true">☰</span></summary><nav aria-label="Tất cả trang">${groups.map(([title,links])=>`<div><strong>${title}</strong>${links.map(([href,label])=>link(href,label)).join('')}</div>`).join('')}</nav></details></div></header>`;
  const footer=`<footer class="portal-footer"><div class="portal-wrap footer-wrap"><div><a class="portal-brand" href="/"><span class="portal-brand-mark" aria-hidden="true">M</span>Monster Math</a><p>Học qua vận động · Lớp 1–5</p></div><nav aria-label="Điều hướng cuối trang">${[['/gioi-thieu/','Giới thiệu'],['/huong-dan/','Hướng dẫn'],['/lien-he/','Hỗ trợ'],['/bao-mat/','Quyền riêng tư']].map(([href,label])=>link(href,label)).join('')}</nav></div></footer>`;
  const bottom=`<nav class="portal-bottom-nav" aria-label="Điều hướng nhanh"><a href="/"${path==='/'?' aria-current="page"':''}>${portalIcon('home')}<span>Trang chủ</span></a><a href="/kho-bai-tap/"${/kho-bai-tap|tao-de-thi|danh-gia/.test(path)?' aria-current="true"':''}>${portalIcon('book')}<span>Bài tập</span></a><a href="/choi/">${portalIcon('play')}<span>Học & chơi</span></a><a href="#portal-mobile-menu" data-more-menu>${portalIcon('grid')}<span>Thêm</span></a></nav>`;
  return html.replace(/<header class="portal-header">[\s\S]*?<\/header>/,header)
    .replace(/<footer class="portal-footer">[\s\S]*?<\/footer>/,footer)
    .replace(/\s*<nav class="portal-bottom-nav"[\s\S]*?<\/nav>/g,'')
    .replace('</body>',bottom+'\n</body>');
}
