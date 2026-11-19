import React from 'react';
import {QRCodeSVG} from 'qrcode.react';
import './public-landing.css';

const features=[
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.9 5.8L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-2.2Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z"/></svg>,title:'AI Agent trên PC',body:'Nhập yêu cầu bằng ngôn ngữ tự nhiên từ điện thoại hoặc máy tính để LinSuMi thực thi trực tiếp trên PC Windows của bạn.'},
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>,title:'Browser & Desktop',body:'Chủ động cấp quyền theo từng tab Chat để AI mở trình duyệt, tra cứu dữ liệu và xử lý công việc trên máy tính.'},
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-12h-7l1-8Z"/></svg>,title:'Workflow cá nhân',body:'Đóng gói các quy trình lặp lại hằng ngày thành lệnh @workflow để gọi nhanh chỉ với một chạm.'},
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg>,title:'Excel, PDF & Tài liệu',body:'Đính kèm hoặc chỉ định file trên PC để AI đối soát số liệu, lập bảng tính Excel có biểu đồ và gửi kết quả về ngay trong Chat.'},
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/></svg>,title:'Nhật ký & Minh bạch chi phí',body:'Theo dõi từng mốc tiến độ nghiệp vụ theo thời gian thực cùng thống kê Token và Credit rõ ràng.'},
 {icon:<svg className="public-svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>,title:'Kết nối có kiểm soát',body:'Dữ liệu nằm trên máy tính của bạn. Quyền thao tác PC mặc định tắt và được bảo vệ bằng xác thực 2FA.'}
];
const demoScenarios=[
 {
  id:'excel',
  label:'Báo cáo Excel',
  tag:'Excel · Đối soát',
  prompt:'Gộp 3 file doanh thu tháng này trên PC, kiểm tra chênh lệch công nợ và xuất báo cáo Excel kèm biểu đồ.',
  steps:[
   {done:true,text:'Đọc và đối soát 1.420 dòng dữ liệu từ 3 bảng tính'},
   {done:true,text:'Tạo sheet Tổng hợp, kiểm chứng 12 công thức & biểu đồ'},
   {done:false,text:'Đang bàn giao file kết quả về đoạn Chat'}
  ],
  artifact:{ext:'XLSX',kind:'is-sheet',name:'Bao_cao_doanh_thu_Q4.xlsx',meta:'148 KB · Đã kiểm chứng công thức'}
 },
 {
  id:'workflow',
  label:'@workflow tự động',
  tag:'Browser + PC',
  prompt:'@tong-hop-don Kiểm tra các đơn hàng mới trên trình duyệt, lọc đơn cần xử lý gấp và lưu danh sách.',
  steps:[
   {done:true,text:'Kích hoạt quy trình @tong-hop-don với quyền Browser'},
   {done:true,text:'Trích xuất 28 đơn mới và phân loại theo trạng thái'},
   {done:false,text:'Đang tổng hợp danh sách ưu tiên gửi bạn'}
  ],
  artifact:{ext:'CSV',kind:'is-sheet',name:'Don_hang_uu_tien_hom_nay.csv',meta:'42 KB · 28 bản ghi đã lọc'}
 },
 {
  id:'remote',
  label:'Điều phối từ xa',
  tag:'Mobile → PC',
  prompt:'Tìm bản hợp đồng PDF mới nhất trong thư mục Dự án trên PC, tóm tắt các điều khoản thanh toán và gửi file qua đây.',
  steps:[
   {done:true,text:'Tìm thấy Hop_dong_dich_vu_2026.pdf trong thư mục Dự án'},
   {done:true,text:'Tóm tắt 4 mốc thanh toán & điều khoản bảo mật chính'},
   {done:false,text:'Đính kèm bản PDF gốc để bạn tải ngay trên điện thoại'}
  ],
  artifact:{ext:'PDF',kind:'is-pdf',name:'Hop_dong_dich_vu_2026.pdf',meta:'1.2 MB · Tải trực tiếp từ PC'}
 }
];
const guide=[
 {title:'Cài đặt và tạo tài khoản',body:'Chạy bộ cài LinSuMi một lần trên PC Windows. Trang web tự mở; lần đầu bạn cần đặt tên đăng nhập và mật khẩu mới, xác nhận lại mật khẩu rồi chọn Hoàn tất thiết lập.'},
 {title:'Đăng nhập và kiểm tra PC',body:'Sau khi thiết lập tài khoản, bạn được đăng nhập trên trình duyệt vừa mở. Khi sử dụng thiết bị khác, chọn Login và nhập thông tin vừa tạo. PC cần kết nối Internet và đang bật.'},
 {title:'Chọn model AI',body:'Trong Chat, chạm biểu tượng Model và chọn model có sẵn trên tài khoản của bạn.'},
 {title:'Bật quyền PC khi cần',body:'Chạm icon PC trong ô Chat và bật Desktop + Browser nếu nhiệm vụ cần tương tác máy tính. Không bật khi chỉ hỏi đáp.'},
 {title:'Gửi yêu cầu và theo dõi',body:'Nhập yêu cầu, có thể thêm tệp bằng dấu +, rồi nhấn Gửi. Mở Logs để xem trạng thái và mức sử dụng.'},
 {title:'Chạy Workflow',body:'Vào Settings → Workflow để tạo hướng dẫn nhiều bước. Trong Chat gõ @ để tìm Workflow và chọn lệnh gọi.'}
];
const zaloGroupUrl='https://zalo.me/g/qf82kiwmexu91zc3s8tr';
const zaloQrUrl='https://zaloapp.com/qr/g/qf82kiwmexu91zc3s8tr?src=qr';
// Stable latest-version URL; new releases need no Vite environment changes.
const installerHref='/download';
const Arrow=()=> <span aria-hidden="true">↗</span>;
const cards=(items)=><div className="public-feature-grid">{items.map(item=>
 <article className="public-feature-card" key={item.title}>
  <div className="public-feature-heading">
   <span className="public-feature-icon" aria-hidden="true">{item.icon}</span>
   <h3>{item.title}</h3>
  </div>
  <p>{item.body}</p>
 </article>)}</div>;

export default function PublicLanding({view='home',onNavigate}){
 const [demoIdx,setDemoIdx]=React.useState(0);
 const activeDemo=demoScenarios[demoIdx]||demoScenarios[0];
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
      aria-current={view==='install'?'page':undefined} onClick={()=>select('install')} aria-label="Hướng dẫn cài đặt">
      <span className="public-nav-long">Hướng dẫn cài đặt</span><span className="public-nav-short">Cài đặt</span></button>
     <button type="button" className={view==='guide'?'is-current':''}
      aria-current={view==='guide'?'page':undefined} onClick={()=>select('guide')} aria-label="Hướng dẫn sử dụng">
      <span className="public-nav-long">Hướng dẫn sử dụng</span><span className="public-nav-short">Sử dụng</span></button>
     <button type="button" className={view==='about'?'is-current':''}
      aria-current={view==='about'?'page':undefined} onClick={()=>select('about')}>About</button>
    </nav>
    <button type="button" className="public-login" onClick={()=>select('login')}>Login <Arrow/></button>
   </header>
   <main id="public-main">
   {view==='home'&&<>
    <section className="public-hero" aria-labelledby="public-title">
     <div className="public-hero-copy">
      <span className="public-eyebrow"><span className="public-pulse"/> LinSuMi · AI DESKTOP WORKSPACE</span>
      <h1 id="public-title">Trợ lý AI làm việc cùng <span>máy tính của bạn.</span></h1>
      <p>Không chỉ trò chuyện. Giao việc từ điện thoại hoặc web để LinSuMi xử lý bảng tính Excel, đọc tài liệu, thao tác trình duyệt trên chính PC Windows của bạn và gửi file kết quả về ngay trong Chat.</p>
      <div className="public-hero-actions">
       <a className="public-primary" href={installerHref}>↓ Tải LinSuMi cho Windows</a>
       <button type="button" className="public-secondary" onClick={()=>select('login')}>Đăng nhập <Arrow/></button>
       <button type="button" className="public-secondary" onClick={()=>select('guide')}>Khám phá cách sử dụng</button>
      </div>
      <div className="public-hero-meta"><span>Xử lý Excel &amp; Tài liệu</span><span>Điều khiển PC từ xa</span><span>Tự động hóa @workflow</span><span>Quyền PC theo từng tab</span></div>
     </div>
     <div className="public-demo" aria-label="Minh họa luồng làm việc LinSuMi">
      <div className="public-demo-top"><span className="public-demo-dots" aria-hidden="true"><i/><i/><i/></span><strong>LinSuMi Chat</strong><span className="public-demo-label">DEMO THỰC TẾ</span></div>
      <div className="public-demo-tabs" role="tablist" aria-label="Kịch bản mẫu LinSuMi">
       {demoScenarios.map((item,idx)=><button key={item.id} type="button" role="tab"
        aria-selected={demoIdx===idx} className={'public-demo-tab'+(demoIdx===idx?' is-active':'')}
        onClick={()=>setDemoIdx(idx)}>{item.label}</button>)}
      </div>
      <div className="public-demo-body">
       <div className="public-demo-message">{activeDemo.prompt}</div>
       <div className="public-demo-agent">
        <div className="public-demo-agent-title"><span className="public-agent-mark">✦</span><strong>LinSuMi Agent</strong><span className="public-demo-tag">{activeDemo.tag}</span></div>
        {activeDemo.steps.map(step=><div className="public-demo-step" key={step.text}>
         {step.done?<span className="public-step-check">✓</span>:<span className="public-step-ring"/>} {step.text}
        </div>)}
        <div className="public-demo-artifact">
         <span className={'public-demo-artifact-badge '+activeDemo.artifact.kind}>{activeDemo.artifact.ext}</span>
         <span className="public-demo-artifact-info"><strong>{activeDemo.artifact.name}</strong><small>{activeDemo.artifact.meta}</small></span>
         <span className="public-demo-artifact-dl" aria-hidden="true">↓</span>
        </div>
       </div>
       <div className="public-demo-input"><span>Giao việc cho PC hoặc gõ @workflow…</span><span className="public-demo-send">↑</span></div>
      </div>
     </div>
    </section>
    <section className="public-trust-strip" aria-label="Cam kết an toàn và kiểm soát">
     <div className="public-trust-item"><strong>Dữ liệu nằm trên PC của bạn</strong><span>Tài liệu và bảng tính được xử lý trực tiếp trên máy tính cá nhân, không cần tải thủ công lên đám mây bên thứ ba.</span></div>
     <div className="public-trust-item"><strong>Chủ động bật/tắt quyền PC</strong><span>Mặc định chỉ hỏi đáp an toàn. AI chỉ thao tác Desktop &amp; Browser ở những tab Chat bạn gạt công tắc cho phép.</span></div>
     <div className="public-trust-item"><strong>Bảo mật 2 lớp &amp; Cài đặt 1 chạm</strong><span>Hỗ trợ Google/Microsoft Authenticator (2FA), mã dự phòng khôi phục và bộ cài tự động trên Windows 10/11.</span></div>
    </section>
    <section className="public-section" aria-labelledby="public-features">
     <div className="public-section-intro"><span className="public-kicker">KHẢ NĂNG</span><h2 id="public-features">Một không gian. Nhiều cách làm việc.</h2>
      <p>Khám phá cách LinSuMi hỗ trợ công việc hằng ngày của bạn.</p></div>
     {cards(features)}
    </section>
    <section className="public-bottom-cta">
     <div><span className="public-kicker">BẮT ĐẦU</span><h2>Kết nối PC của bạn với LinSuMi</h2>
      <p>Cài đặt một lần trên Windows, tự động kết nối, sau đó tạo tài khoản để bắt đầu sử dụng.</p></div>
     <button type="button" className="public-primary" onClick={()=>select('install')}>Hướng dẫn cài đặt <Arrow/></button>
    </section>
   </>}
   {view==='about'&&<section className="public-about" aria-labelledby="public-about-title">
    <div className="public-about-intro">
     <span className="public-eyebrow"><span className="public-pulse"/> LinSuMi · ABOUT</span>
     <h1 id="public-about-title">Kết nối với <span>LinSuMi.</span></h1>
     <p>Thông tin liên hệ và cộng đồng Zalo dành cho người dùng LinSuMi. Rất vui được đồng hành cùng bạn!</p>
    </div>
    <div className="public-about-layout">
     <article className="public-about-card public-about-person">
      <div className="public-about-card-top"><span className="public-about-kicker">NGƯỜI LIÊN HỆ</span><span className="public-about-sparkle" aria-hidden="true">✦</span></div>
      <div className="public-about-heading public-about-heading-person">
       <div className="public-about-avatar" aria-hidden="true">DV</div>
       <h2>Dương Tuấn Vũ</h2>
      </div>
      <p className="public-about-role">Liên hệ và hỗ trợ LinSuMi</p>
      <div className="public-about-contact-box">
       <span className="public-about-contact-icon" aria-hidden="true"><svg className="public-svg-icon" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92Z"/></svg></span>
       <div><span className="public-about-field">Số điện thoại</span>
        <a href="tel:0936831312">0936831312</a></div>
       <span className="public-about-end-icon" aria-hidden="true">↗</span>
      </div>
      <p className="public-about-footnote">Có câu hỏi hoặc cần hỗ trợ? Bạn có thể liên hệ trực tiếp qua số điện thoại trên.</p>
     </article>
     <article className="public-about-card public-about-zalo">
      <div className="public-about-card-top"><span className="public-about-kicker">CỘNG ĐỒNG LinSuMi</span><span className="public-about-community-badge">Zalo Group</span></div>
      <div className="public-about-heading public-about-heading-zalo">
       <span className="public-about-zalo-icon" aria-hidden="true">Z</span>
       <h2>Tham gia nhóm Zalo</h2>
      </div>
      <p>Kết nối, trao đổi kinh nghiệm và nhận hỗ trợ cùng cộng đồng LinSuMi.</p>
      <div className="public-about-qr-panel">
       <div className="public-about-qr" aria-label="Mã QR tham gia nhóm Zalo LinSuMi">
        <QRCodeSVG value={zaloQrUrl} size={252} level="H" marginSize={1}
         title="Quét mã QR để tham gia nhóm Zalo LinSuMi"/>
        <span className="public-about-zalo-mark" aria-hidden="true">Zalo</span>
       </div>
       <span>Quét mã bằng ứng dụng Zalo</span>
      </div>
      <a className="public-primary public-about-join" href={zaloGroupUrl} target="_blank" rel="noopener noreferrer">
       Tham gia nhóm Zalo <Arrow/>
      </a>
      <a className="public-about-group-link" href={zaloGroupUrl} target="_blank" rel="noopener noreferrer">{zaloGroupUrl}</a>
     </article>
    </div>
   </section>}
   {view==='install'&&<div className="public-document">
    <span className="public-kicker">BẮT ĐẦU TRÊN WINDOWS</span>
    <h1>Hướng dẫn cài đặt LinSuMi</h1>
    <p className="public-lead">Chỉ cần cài đặt một lần trên PC Windows 10/11 (64-bit) có Internet. LinSuMi sẽ tự thiết lập các thành phần cần thiết, kết nối thiết bị và mở trang để bạn tạo tài khoản.</p>
    <div className="public-guide-grid">
     <article className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">01</span><h2>Tải bộ cài LinSuMi</h2></div>
      <p>Tải bộ cài LinSuMi dành cho Windows từ nguồn phát hành chính thức. Nếu nhận được tệp nén, hãy giải nén trước khi chạy bộ cài.</p>
      <div className="public-download-action">
       <a className="public-primary" href={installerHref}>↓ Tải LinSuMi cho Windows</a>
      </div></article>
     <article className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">02</span><h2>Nhấp đúp để cài đặt</h2></div>
      <p>Mở file cài đặt LinSuMi. Khi Windows hiện hộp thoại hỏi cấp quyền thay đổi thiết bị (UAC), chọn <strong>Yes</strong> để tiếp tục.</p>
      <p>Không cần nhập địa chỉ máy chủ hay cấu hình kết nối thủ công. LinSuMi tự cài các thành phần và kết nối máy tính của bạn.</p></article>
     <article className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">03</span><h2>Chờ trang LinSuMi tự mở</h2></div>
      <p>Khi quá trình cài đặt hoàn tất, trình duyệt sẽ tự mở trang LinSuMi và chuyển bạn đến bước thiết lập tài khoản lần đầu.</p></article>
     <article className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">04</span><h2>Đổi tên đăng nhập và mật khẩu</h2></div>
      <p>Tại màn hình <strong>Hoàn tất tài khoản sau khi setup PC</strong>, nhập <strong>Tên đăng nhập mới</strong>, <strong>Mật khẩu mới</strong> và <strong>Xác nhận mật khẩu</strong>, rồi chọn <strong>Hoàn tất thiết lập</strong>.</p>
      <p>Tên đăng nhập từ 5–40 ký tự, bắt đầu bằng chữ cái thường; mật khẩu từ 8 ký tự, có chữ hoa, chữ thường, chữ số và ký tự đặc biệt. Đây là thông tin bạn sẽ dùng để đăng nhập về sau.</p></article>
     <article className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">05</span><h2>Bắt đầu sử dụng</h2></div>
      <p>Sau khi lưu thông tin tài khoản thành công, LinSuMi giữ bạn đăng nhập. Vào Chat để gửi yêu cầu đầu tiên và kiểm tra PC của bạn đã kết nối.</p>
     </article>
    </div>
    <div className="public-document-note"><strong>Lưu ý:</strong> Chỉ cần chạy bộ cài một lần để thiết lập. Những lần sau, bạn dùng tên đăng nhập và mật khẩu mới ở nút <strong>Login</strong>. Để AI thực hiện công việc trên máy tính, PC cần bật, kết nối Internet và Agent đang hoạt động.</div>
    <div className="public-guide-actions"><button type="button" className="public-primary" onClick={()=>select('login')}>Đã cài đặt? Login <Arrow/></button><button type="button" className="public-secondary" onClick={()=>select('guide')}>Xem hướng dẫn sử dụng</button></div>
   </div>}
   {view==='guide'&&<div className="public-document">
    <span className="public-kicker">SỬ DỤNG LinSuMi</span>
    <h1>Hướng dẫn sử dụng</h1>
    <p className="public-lead">Từ đăng nhập đến gửi yêu cầu cho AI Agent, theo dõi kết quả và gọi Workflow chỉ với vài thao tác.</p>
    <div className="public-guide-grid">{guide.map((item,i)=><article key={item.title} className="public-guide-card"><div className="public-guide-heading"><span className="public-guide-number">{String(i+1).padStart(2,'0')}</span><h2>{item.title}</h2></div><p>{item.body}</p></article>)}</div>
    <div className="public-document-note"><strong>Lưu ý:</strong> Workflow chạy theo hướng dẫn AI và có thể dừng khi gặp lỗi hoặc không xác minh được kết quả. Các thao tác Browser/Desktop chỉ khả dụng khi PC và quyền công cụ cho phép.</div>
    <div className="public-guide-actions"><button type="button" className="public-secondary" onClick={()=>select('install')}>Xem hướng dẫn cài đặt</button><button type="button" className="public-primary" onClick={()=>select('login')}>Mở Login <Arrow/></button></div>
   </div>}
   </main>
   <footer className="public-footer"><span>© LinSuMi · Trợ lý AI trên máy tính</span><span>AI Chat · Workflow · Kết nối PC</span></footer>
  </div>
 </div>;
}
