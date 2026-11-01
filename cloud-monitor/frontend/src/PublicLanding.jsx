import React from 'react';
import './public-landing.css';

const docs='https://github.com/duongtuanvu/mcp/blob/v4/packaging/README-V4.md';
const features=[
 {icon:'✦',title:'AI Agent trên PC',body:'Gửi yêu cầu qua Chat; Codex SDK xử lý nhiệm vụ với công cụ được cấp quyền trên máy tính.'},
 {icon:'▣',title:'Browser & Desktop',body:'Cho phép Agent dùng Browser/Desktop khi bạn bật công tắc PC. Mặc định công cụ remote tắt.'},
 {icon:'↗',title:'Workflow cá nhân',body:'Tạo quy trình bằng mô tả tự nhiên trong Settings và gọi trực tiếp qua @workflow.'},
 {icon:'◫',title:'Tài liệu & tệp đính kèm',body:'Gửi tài liệu từ Chat để Agent phân tích, soạn thảo và hỗ trợ công việc với các skill tương ứng.'},
 {icon:'≋',title:'Nhật ký & Token',body:'Theo dõi trạng thái Job, lịch sử yêu cầu, chi tiết thực thi và số token đã được ghi nhận.'},
 {icon:'◎',title:'Kết nối có kiểm soát',body:'PC Agent liên lạc với Cloudflare qua kết nối đã xác thực. Quyền công cụ được chọn riêng cho từng Job.'}
];
const guide=[
 {title:'Đăng nhập và kết nối',body:'Chọn Login, đăng nhập bằng tài khoản LinSuMi. Kiểm tra PC đã được cài Agent và đang kết nối.'},
 {title:'Chọn model AI',body:'Trong thanh Chat, chạm biểu tượng Model, chọn AI Provider rồi chọn model đang hoạt động. Khả năng thực thi tùy runtime được hỗ trợ.'},
 {title:'Bật quyền PC khi cần',body:'Chạm icon PC trong ô Chat và bật Desktop + Browser nếu nhiệm vụ cần tương tác máy tính. Không bật khi chỉ hỏi đáp.'},
 {title:'Gửi yêu cầu và theo dõi',body:'Nhập nội dung, có thể đính kèm tài liệu; nhấn Send. Mở Logs để xem kết quả và token sử dụng.'},
 {title:'Chạy Workflow',body:'Vào Settings → Workflow để tạo hướng dẫn nhiều bước. Trong Chat gõ @ để tìm Workflow và chọn lệnh gọi.'}
];
const Arrow=()=> <span aria-hidden="true">↗</span>;
const cards=(items)=><div className="public-feature-grid">{items.map(item=>
 <article className="public-feature-card" key={item.title}>
  <span className="public-feature-icon" aria-hidden="true">{item.icon}</span>
  <h3>{item.title}</h3><p>{item.body}</p>
 </article>)}</div>;

export default function PublicLanding({view='home',onNavigate}){
 const select=next=>{onNavigate(next);};
 return <div id="public-landing" className="public-landing">
  <div className="public-page-shell">
   <header className="public-topbar">
    <button type="button" className="public-brand" aria-label="LinSuMi — Trang chủ" onClick={()=>select('home')}>
     <span className="public-brand-mark">L</span>
     <span>Lin<span className="public-brand-accent">SuMi</span></span>
    </button>
    <nav className="public-navigation" aria-label="Điều hướng công khai">
     <button type="button" className={view==='home'?'is-current':''}
      aria-current={view==='home'?'page':undefined} onClick={()=>select('home')}>Trang chủ</button>
     <button type="button" className={view==='install'?'is-current':''}
      aria-current={view==='install'?'page':undefined} onClick={()=>select('install')}>Hướng dẫn cài đặt</button>
     <button type="button" className={view==='guide'?'is-current':''}
      aria-current={view==='guide'?'page':undefined} onClick={()=>select('guide')}>Hướng dẫn sử dụng</button>
    </nav>
    <button type="button" className="public-login" onClick={()=>select('login')}>Login <Arrow/></button>
   </header>
   <main id="public-main">
   {view==='home'&&<>
    <section className="public-hero" aria-labelledby="public-title">
     <div className="public-hero-copy">
      <span className="public-eyebrow"><span className="public-pulse"/> LIN SUMI · AI DESKTOP WORKSPACE</span>
      <h1 id="public-title">Trợ lý AI làm việc cùng <span>máy tính của bạn.</span></h1>
      <p>Không chỉ trò chuyện. LinSuMi kết nối AI với công cụ trên PC để hỗ trợ xử lý tài liệu, làm việc trên Browser và tự động hóa các nhiệm vụ theo yêu cầu.</p>
      <div className="public-hero-actions">
       <button type="button" className="public-primary" onClick={()=>select('login')}>Đăng nhập để bắt đầu <Arrow/></button>
       <button type="button" className="public-secondary" onClick={()=>select('guide')}>Khám phá cách sử dụng</button>
      </div>
      <div className="public-hero-meta"><span>Codex SDK</span><span>Browser / Desktop MCP</span><span>Workflow</span></div>
     </div>
     <div className="public-demo" aria-label="Minh họa luồng làm việc LinSuMi">
      <div className="public-demo-top"><span className="public-demo-dots" aria-hidden="true"><i/><i/><i/></span><strong>LinSuMi Chat</strong><span className="public-demo-label">DEMO</span></div>
      <div className="public-demo-body">
       <div className="public-demo-message">Mở trình duyệt và tổng hợp dữ liệu từ các tài liệu hôm nay.</div>
       <div className="public-demo-agent">
        <div className="public-demo-agent-title"><span className="public-agent-mark">✦</span><strong>AI Agent</strong><span className="public-demo-tag">Minh họa</span></div>
        <div className="public-demo-step"><span className="public-step-check">✓</span> Tiếp nhận yêu cầu</div>
        <div className="public-demo-step"><span className="public-step-check">✓</span> Chọn công cụ phù hợp</div>
        <div className="public-demo-step"><span className="public-step-ring"/> Thực hiện và trả kết quả</div>
       </div>
       <div className="public-demo-input"><span>Nhập yêu cầu của bạn…</span><span className="public-demo-send">↑</span></div>
      </div>
     </div>
    </section>
    <section className="public-section" aria-labelledby="public-features">
     <div className="public-section-intro"><span className="public-kicker">KHẢ NĂNG</span><h2 id="public-features">Một không gian. Nhiều cách làm việc.</h2>
      <p>Những thành phần nổi bật đang được xây dựng trong LinSuMi V4.</p></div>
     {cards(features)}
    </section>
    <section className="public-bottom-cta">
     <div><span className="public-kicker">BẮT ĐẦU</span><h2>Kết nối PC của bạn với LinSuMi</h2>
      <p>Xem hướng dẫn cài Agent trên Windows và cách gửi nhiệm vụ đầu tiên.</p></div>
     <button type="button" className="public-primary" onClick={()=>select('install')}>Hướng dẫn cài đặt <Arrow/></button>
    </section>
   </>}
   {view==='install'&&<div className="public-document">
    <span className="public-kicker">BẮT ĐẦU VỚI WINDOWS</span>
    <h1>Hướng dẫn cài đặt LinSuMi V4</h1>
    <p className="public-lead">Dành cho Windows 10/11 x64. Sử dụng đúng <strong>bộ cài V4</strong>; file <code>setup.cmd</code> ở thư mục gốc repository vẫn thuộc V2.</p>
    <div className="public-guide-grid">
     <article className="public-guide-card"><span className="public-guide-number">01</span><h2>Chuẩn bị bộ cài V4</h2>
      <p>Nhận bản ZIP V4 từ người quản trị hoặc bộ phát hành được xác minh. Giải nén vào thư mục riêng, không ghi đè cài đặt đang sử dụng.</p></article>
     <article className="public-guide-card"><span className="public-guide-number">02</span><h2>Chạy cài đặt V4</h2>
      <p>Mở PowerShell tại thư mục vừa giải nén và chạy:</p>
      <code className="public-command">powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\setup-v4.ps1</code>
      <p>Xác nhận UAC khi Windows yêu cầu. Bộ cài cần cấu hình Monitor/Provisioner hợp lệ do quản trị viên cung cấp.</p></article>
     <article className="public-guide-card"><span className="public-guide-number">03</span><h2>Đăng nhập tài khoản</h2>
      <p>Hoàn tất thiết lập tài khoản theo hướng dẫn của bộ cài. Mở Cloud Monitor và đăng nhập để kiểm tra PC đã xuất hiện.</p></article>
     <article className="public-guide-card"><span className="public-guide-number">04</span><h2>Kiểm tra kết nối</h2>
      <p>PC phải kết nối mạng và Agent đang chạy. Khi gửi công việc cần Browser/Desktop, bật quyền PC trong Chat trước khi gửi.</p></article>
    </div>
    <div className="public-document-note"><strong>Dành cho Admin:</strong> Cloudflare Worker, D1 migration và cấu hình Monitor/Provisioner cần được triển khai riêng trước khi cấp bộ cài cho user. Không chạy script V2 chỉ vì README gốc còn nhắc tới nó.</div>
    <div className="public-guide-actions"><a href={docs} target="_blank" rel="noopener noreferrer" className="public-secondary">Xem tài liệu cài V4 <Arrow/></a><button type="button" className="public-primary" onClick={()=>select('login')}>Đi tới Login <Arrow/></button></div>
   </div>}
   {view==='guide'&&<div className="public-document">
    <span className="public-kicker">SỬ DỤNG LIN SUMI</span>
    <h1>Hướng dẫn sử dụng</h1>
    <p className="public-lead">Từ đăng nhập đến gửi yêu cầu cho AI Agent, theo dõi kết quả và gọi Workflow chỉ với vài thao tác.</p>
    <div className="public-guide-grid">{guide.map((item,i)=><article key={item.title} className="public-guide-card"><span className="public-guide-number">{String(i+1).padStart(2,'0')}</span><h2>{item.title}</h2><p>{item.body}</p></article>)}</div>
    <div className="public-document-note"><strong>Lưu ý:</strong> Workflow chạy theo hướng dẫn AI và có thể dừng khi gặp lỗi hoặc không xác minh được kết quả. Các thao tác Browser/Desktop chỉ khả dụng khi PC và quyền công cụ cho phép.</div>
    <div className="public-guide-actions"><button type="button" className="public-secondary" onClick={()=>select('install')}>Xem hướng dẫn cài đặt</button><button type="button" className="public-primary" onClick={()=>select('login')}>Mở Login <Arrow/></button></div>
   </div>}
   </main>
   <footer className="public-footer"><span>© LinSuMi · AI Desktop Workspace</span><span>Windows Agent · Cloud Monitor · Codex SDK</span></footer>
  </div>
 </div>;
}
