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
  if (!html.includes('<header class="portal-header">') || !html.includes('<footer class="portal-footer">')) return html;
  const link=(href,label)=>`<a href="${href}"${path===href?' aria-current="page"':''}>${label}</a>`;
  const nav=groups.map(([title,links])=>`<details class="nav-group"><summary>${title}</summary><div class="nav-dropdown">${links.map(([href,label])=>link(href,label)).join('')}</div></details>`).join('');
  const header=`<header class="portal-header"><div class="portal-wrap nav-wrap"><a class="portal-brand" href="/" aria-label="Monster Math – Trang chủ"><span class="portal-brand-mark" aria-hidden="true">M</span>Monster Math</a><nav class="portal-desktop-nav" aria-label="Điều hướng chính">${nav}</nav><a class="cta header-play" href="/choi/">Chơi thử</a><details class="portal-mobile-menu" id="portal-mobile-menu"><summary aria-label="Mở menu"><span aria-hidden="true">☰</span></summary><nav aria-label="Tất cả trang">${groups.map(([title,links])=>`<div><strong>${title}</strong>${links.map(([href,label])=>link(href,label)).join('')}</div>`).join('')}</nav></details></div></header>`;
  const footer=`<footer class="portal-footer"><div class="portal-wrap footer-wrap">
    <div class="footer-brand"><a class="portal-brand" href="/"><span class="portal-brand-mark" aria-hidden="true">M</span>Monster Math</a><p>Học qua vận động · Lớp 1–5</p></div>
    <section class="footer-contact" aria-label="Thông tin liên hệ">
      <div class="footer-contact-heading"><span class="footer-contact-label">Liên hệ</span><strong>Dương Tuấn Vũ</strong></div>
      <div class="footer-contact-actions">
        <a class="footer-contact-link" href="tel:+84936831312" aria-label="Gọi Dương Tuấn Vũ qua số 0936 831 312"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.14 4.2 2 2 0 0 1 4.13 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.79a2 2 0 0 1-.45 2.11L8.1 9.9a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.89.34 1.83.58 2.79.7A2 2 0 0 1 22 16.92Z"/></svg><span>0936 831 312</span></a>
        <a class="footer-contact-link footer-contact-zalo" href="https://zalo.me/0936831312" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="Liên hệ Dương Tuấn Vũ qua Zalo"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="1" y="1" width="30" height="30" rx="8" fill="#0068ff"/><path d="M7 7.5h18a2 2 0 0 1 2 2V20a3 3 0 0 1-3 3h-7l-6 4v-4H9a3 3 0 0 1-3-3V9.5a2 2 0 0 1 2-2Z" fill="#fff"/><text x="16" y="18.5" fill="#0068ff" font-family="Arial,sans-serif" font-size="7.2" font-weight="800" text-anchor="middle">Zalo</text></svg><span>Zalo</span></a>
      </div>
    </section>
    <nav aria-label="Điều hướng cuối trang">${[['/gioi-thieu/','Giới thiệu'],['/huong-dan/','Hướng dẫn'],['/lien-he/','Hỗ trợ'],['/bao-mat/','Quyền riêng tư']].map(([href,label])=>link(href,label)).join('')}</nav>
  </div></footer>`;
  const bottom=`<nav class="portal-bottom-nav" aria-label="Điều hướng nhanh"><a href="/"${path==='/'?' aria-current="page"':''}>${portalIcon('home')}<span>Trang chủ</span></a><a href="/kho-bai-tap/"${/kho-bai-tap|tao-de-thi|danh-gia/.test(path)?' aria-current="true"':''}>${portalIcon('book')}<span>Bài tập</span></a><a href="/choi/">${portalIcon('play')}<span>Học & chơi</span></a><a href="#portal-mobile-menu" data-more-menu>${portalIcon('grid')}<span>Thêm</span></a></nav>`;
  return html.replace(/<header class="portal-header">[\s\S]*?<\/header>/,header)
    .replace(/<footer class="portal-footer">[\s\S]*?<\/footer>/,footer)
    .replace(/\s*<nav class="portal-bottom-nav"[\s\S]*?<\/nav>/g,'')
    .replace('</body>',bottom+'\n</body>');
}
