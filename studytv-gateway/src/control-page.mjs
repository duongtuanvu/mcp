// The Worker serves this document with script-src 'self'. Keep artwork inline,
// controls semantic, and all event handlers in /control.js.
const paths = {
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v3M17 21h4M14 19v2"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 6 0 0 1 15 0"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  refresh: '<path d="M20.5 10a8.5 8.5 0 1 0-.2 5M21 4v6h-6"/>',
  history: '<path d="M3 5v5h5M3.5 10a8.5 8.5 0 1 1 1.2 6M12 7v5l3 2"/>',
  sliders: '<path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  update: '<path d="M5 16v4h14v-4M12 15V3m-5 5 5-5 5 5"/>',
  start: '<path d="M6 4v16l13-8Z" fill="currentColor"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  calculator: '<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8M8 12h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1m4 0h.1" stroke-width="2.4"/>',
  conversation: '<path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/>',
  ruler: '<path d="m2 15 13-13 7 7L9 22ZM12 5l3 3M9 8l2 2m-5 1 3 3"/>',
  book: '<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14"/>',
};
const icon = name => `<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;

const brand = `<span class="brand">
  <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect width="40" height="40" rx="12" fill="#4452de"/>
    <path d="m15 7 5 5 5-5M16 32h8" stroke="white" stroke-width="2.3" stroke-linecap="round"/>
    <rect x="6" y="11" width="28" height="19" rx="6" fill="white"/>
    <path d="M17 15.5v10l9-5Z" fill="#4452de" stroke="#4452de" stroke-linejoin="round" stroke-width="2"/>
  </svg><span>Study<b>TV</b></span>
</span>`;

// Shared vector illustration: no image CDN, tracking request or webfont needed.
const classroom = `<svg class="classroom" viewBox="0 0 410 238" fill="none" aria-hidden="true">
  <circle cx="224" cy="135" r="128" fill="white" opacity=".33"/>
  <circle cx="224" cy="135" r="112" stroke="white" stroke-width="2" stroke-dasharray="5 8"/>
  <ellipse cx="208" cy="206" rx="165" ry="14" fill="#657ddd" opacity=".18"/>
  <path d="M72 47q3 14 14 16-11 3-14 16-3-13-14-16 11-2 14-16Z" fill="#ffac37"/>
  <path d="M357 97q2 10 11 12-9 2-11 12-2-10-11-12 9-2 11-12Z" fill="#635fdf"/>
  <circle cx="22" cy="114" r="5" fill="#31bbbd"/><circle cx="315" cy="26" r="6" fill="#fff"/>
  <path d="m143 201 11-25m109 0 12 25" stroke="#292f6f" stroke-linecap="round" stroke-width="12"/>
  <g transform="rotate(-4 202 124)">
    <rect x="99" y="67" width="206" height="125" rx="24" fill="#36368c"/>
    <rect x="92" y="60" width="206" height="125" rx="24" fill="#5559e3"/>
    <rect x="101" y="69" width="188" height="107" rx="17" fill="#262d68"/>
    <path d="M112 143V88a8 8 0 0 1 8-8h104Z" fill="#404784" opacity=".65"/>
    <path d="M159 117q8-15 16 0M215 117q8-15 16 0M184 131q11 15 22 0" stroke="white" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="156" cy="133" rx="10" ry="5" fill="#ff9085"/><ellipse cx="234" cy="133" rx="10" ry="5" fill="#ff9085"/>
    <circle cx="266" cy="180" r="2.5" fill="#61e5c6"/>
  </g>
  <g transform="rotate(10 235 50)">
    <path d="M194 44v24q44 17 87 0V44" fill="#363179"/>
    <path d="m167 41 70-23 73 23-73 24Z" fill="#292f6f"/>
    <path d="m169 40 68-22 71 22-70 16Z" fill="#474393"/>
    <path d="m237 40 54 5v23" stroke="#ffb336" stroke-width="4" stroke-linecap="round"/>
    <path d="M285 82q1-20 6-20t6 20Z" fill="#ffb336"/>
  </g>
  <g transform="translate(24 135)">
    <path d="M101 72H17a12 12 0 0 1 0-24h84Z" fill="#0da796"/>
    <path d="M101 67H19a7 7 0 0 1 0-14h82q-4 7 0 14Z" fill="white"/>
    <rect x="18" y="28" width="95" height="21" rx="7" fill="#ff885d"/>
    <path d="M28 33v11m70-11v11" stroke="#ffcdac" stroke-width="4"/>
    <g transform="rotate(-9 56 23)">
      <path d="M11 5h77a11 11 0 0 1 0 22H11Z" fill="#ffbb37"/>
      <path d="M11 10h75a6 6 0 0 1 0 12H11q4-6 0-12Z" fill="#fff8e8"/>
    </g>
  </g>
  <g transform="translate(296 95)">
    <path d="M42 60Q13 25 25 11 53 19 42 60Zm1 8Q57 17 82 34 82 56 43 68Z" fill="#14ad95"/>
    <path d="M40 72Q7 69 4 36q27-3 36 36Z" fill="#5cd6ae"/>
    <path d="M20 60h48l-5 40q-1 8-10 8H35q-9 0-10-8Z" fill="#ff966b"/>
    <rect x="16" y="57" width="56" height="12" rx="5" fill="#ffb080"/>
  </g>
</svg>`;

const subjects = [
  ["Toán", "calculator"], ["Tiếng Anh", "conversation"],
  ["Toán tiếng Anh", "ruler"], ["Tiếng Việt", "book"],
];

export const CONTROL_HTML = `<!doctype html>
<html lang="vi"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f5f7fc"><title>StudyTV · Điều khiển</title>
<style>
:root{
  color-scheme:light; --ink:#19254b; --muted:#536481; --blue:#414bd2; --line:#e0e6f2; --pale:#eff2ff;
  --wash:linear-gradient(114deg,#e7efff 0%,#e3edff 42%,#d5edff 75%,#c2f4ef 100%);
}
*{box-sizing:border-box}
[hidden]{display:none!important}
html,body{height:100%;width:100%;margin:0;overflow:hidden;-webkit-text-size-adjust:100%}
body{background:#f5f7fc;color:var(--ink);font:15px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif}
h1,h2,p{margin:0}h2{font-size:22px;letter-spacing:-.55px;line-height:1.3}
p,small{color:var(--muted);overflow-wrap:anywhere}small{font-size:13px}
button,input,select{font:inherit;touch-action:manipulation}
button{
  display:inline-flex;justify-content:center;align-items:center;gap:8px;cursor:pointer;min-height:44px;
  border:1px solid transparent;border-radius:12px;padding:10px 16px;font-weight:650;line-height:1.35;
  color:var(--ink);background:white
}
button:disabled{cursor:default;color:#63708e;background:#f2f4fa;box-shadow:none}
button:not(:disabled):active{filter:brightness(.94)}
@media(hover:hover){button:not(:disabled):hover{filter:brightness(.95)}}
:focus-visible{outline:3px solid #1e48bd;outline-offset:3px}
.primary{background:var(--blue);color:white;box-shadow:0 4px 10px #3444b322}
.minor{background:var(--pale);color:#3741bd}
.stop{background:#ffebee;color:#ac2341}
.icon{flex:none;vertical-align:middle}
label{display:block;font-size:14px;font-weight:600;margin-bottom:6px}
input,select{font-size:16px;height:46px;border:1px solid #cdd5e5;background:#fff;color:var(--ink);border-radius:11px;padding:0 12px;min-width:0;max-width:100%;width:100%}
input::placeholder{color:#67758e}
input:focus,select:focus{border-color:var(--blue);outline:3px solid #4653d929}
.app{
  width:min(100%,1112px);height:100vh;height:100dvh;margin:auto;display:flex;flex-direction:column;gap:24px;overflow:auto;
  padding:max(22px,env(safe-area-inset-top)) max(32px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(32px,env(safe-area-inset-left))
}
.bar,.bar h1,.brand,.account-actions,.status,.badge,.stats-head,.stat-title,.numbers,.pop-head,.history-top,.tools,.pager,.pager-ctrl{display:flex;align-items:center}
.bar,.stats-head,.numbers,.pop-head,.pager{justify-content:space-between}
.bar{flex:none;gap:10px;margin-bottom:4px}
.brand{gap:10px;font-size:25px;font-weight:800;letter-spacing:-1px;line-height:1}.brand b{color:var(--blue)}
.subtitle{font-size:15px;font-weight:550;line-height:1.25;color:var(--muted);border-left:1px solid #d1d9ea;margin-left:18px;padding-left:18px}
.account-actions{gap:12px}
.account-actions button{border-color:var(--line);box-shadow:0 2px 5px #23387d05;font-size:14px}
#qr-shortcut{color:var(--blue)}
.account-menu{position:relative}
#account-name{display:block;max-width:185px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:34px}
.account-menu:after{content:"";position:absolute;top:16px;right:17px;width:6px;height:6px;border:solid var(--muted);border-width:0 1.8px 1.8px 0;transform:rotate(45deg);pointer-events:none}
#logout-panel{position:absolute;right:0;top:calc(100% + 8px);z-index:4;padding:7px;background:white;border-radius:16px;box-shadow:0 10px 34px #151c5026}
#logout{white-space:nowrap;min-width:140px}

.card{border-radius:24px;background:white;border:1px solid var(--line);box-shadow:0 5px 20px #253f8406}
.hero{position:relative;overflow:hidden;flex:none;padding:32px 38px;background:var(--wash);border-color:#d6e6fa}
.hero .classroom{position:absolute;width:min(46%,450px);max-height:100%;right:4%;top:50%;transform:translateY(-50%)}
.summary{position:relative;max-width:51%}
.status{gap:14px;font-size:14px;font-weight:600;color:#40527e;flex-wrap:wrap}
.badge{background:#fff;border-radius:99px;font-size:13px;gap:8px;padding:6px 12px;box-shadow:0 2px 6px #3041a109}
.dot{width:9px;height:9px;border-radius:50%;background:#8090ae;flex:none}
.dot.on{background:#00a982;box-shadow:0 0 0 3px #d7f7ee}.dot.off{background:#d05e32;box-shadow:0 0 0 3px #ffefda}
.countdown{display:flex;flex-direction:column;gap:5px;margin-top:15px;color:#3d4e78;font-weight:500}
#timer-value{letter-spacing:-2px;font-size:54px;font-variant-numeric:tabular-nums;line-height:1.1}
.countdown:not([hidden])+#idle-title{display:none}
#idle-title{font-size:32px;letter-spacing:-1px;margin:22px 0;line-height:1.25}
#watch-reason{font-size:13px;color:#784015;margin-top:10px}
#toggle-controls{margin-top:20px;padding-inline:20px}
#countdown[hidden]~#toggle-controls{margin-top:0}
#notice:not(:empty){display:block;overflow-wrap:anywhere;font-size:14px;margin-top:10px}
.stats{flex:none;padding:28px 32px}
.stats-head{gap:10px;flex-wrap:wrap}
#stats-total{display:block;color:var(--muted);margin-top:4px;font-variant-numeric:tabular-nums}
#view-history .desktop{margin-left:-4px}
.stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin:24px 0 16px}
.stat-subject{display:flex;flex-direction:column;--accent:#4753d6;--tint:#e8eaff;--base:#f5f6ff;background:var(--base);border-radius:18px;padding:18px}
.stat-subject:nth-child(2){--accent:#007c67;--tint:#c9f4e7;--base:#ecfaf7}
.stat-subject:nth-child(3){--accent:#a75005;--tint:#ffe6bc;--base:#fff7e9}
.stat-subject:nth-child(4){--accent:#8c3bbb;--tint:#f0ddfc;--base:#faf3ff}
.stat-title{flex:1;font-weight:650;font-size:15px;gap:10px}
.symbol{background:var(--tint);color:var(--accent);display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:11px}
.numbers{margin:14px 0 10px;font-variant-numeric:tabular-nums}
.numbers strong{font-size:27px;letter-spacing:-.9px}
.numbers span{font-size:14px;color:var(--accent);font-weight:650}
.track{background:var(--tint);height:7px;overflow:hidden;border-radius:7px}
.track>span{display:block;height:100%;background:var(--accent);border-radius:inherit;width:0}

/* Keep the table's own scroll area and pager in view, even on small screens. */
.history{display:flex;flex-direction:column;flex:1;min-height:320px;overflow:hidden}
.app.in-history .hero{padding:12px 18px;border-radius:16px;overflow:visible}
.in-history .hero .classroom,.in-history #idle-title,.in-history #timer-label{display:none}
.in-history .summary{display:flex;align-items:center;gap:18px;max-width:none;flex-wrap:wrap}
.in-history #toggle-controls{margin:0 0 0 auto}
.in-history .countdown{margin:0}
.in-history #timer-value{font-size:24px;letter-spacing:-.5px}
.in-history #watch-reason,.in-history #notice:not(:empty){order:5;flex:1 0 100%;margin:0}
.history-top{gap:16px;padding:18px 22px;flex-wrap:wrap}
.tools{margin-left:auto;gap:8px;min-width:0}
#search{width:min(290px,40vw)}
.scroller{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;border-block:1px solid var(--line)}
.scroller:focus-visible{outline-offset:-3px}
table{width:100%;border-spacing:0;table-layout:fixed}
th,td{text-align:left;font-size:14px;padding:15px 16px;overflow-wrap:anywhere;border-bottom:1px solid var(--line)}
th{position:sticky;top:0;background:#f5f7ff;color:#40557b;font-size:13px;z-index:1}
th:nth-child(1){width:32%}th:nth-child(2),th:nth-child(3){width:18%}th:nth-child(4){width:14%}th:nth-child(5){width:18%}
tbody tr:hover{background:#fafbff}.correct{color:#047252;font-weight:650}.wrong{color:#b91d43;font-weight:650}
.correct:after{content:" ✓"}.wrong:after{content:" ✕"}
.empty{text-align:center;padding:36px 12px;color:var(--muted)}
.pager{font-size:14px;color:var(--muted);padding:14px 20px;gap:8px;flex-wrap:wrap}
.pager-ctrl{gap:10px}.pager-ctrl select{width:auto;font-size:16px;height:44px}
.pager-ctrl button,#refresh,#close-controls{width:44px;padding:0}
#page-label{white-space:nowrap;font-variant-numeric:tabular-nums}

/* One backdrop and one scrollable dialog, including the QR camera. */
.control-backdrop,.overlay{position:fixed;inset:0;background:#14245370;z-index:6;backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
.control-backdrop[hidden]{display:none}
.overlay{display:grid;place-items:center;padding:16px;z-index:8}
.dialog,.login-box{background:#fff;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 20px 64px #12215c33;border-radius:24px;width:min(100%,440px);padding:24px}
.control-pop{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:min(calc(100% - 32px),450px);z-index:7}
.pop-head{margin-bottom:18px}
.menu-list{display:grid;gap:10px}
.menu-link{gap:12px;border:1px solid var(--line);min-height:58px;justify-content:flex-start;text-align:left}
.menu-link:not(:disabled) .icon{color:var(--blue)}
.menu-link :last-child{margin-left:auto}
.menu-link small{text-align:right;font-size:12px}
.form,.buttons{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:16px 12px}
.form{margin-top:18px}
#bank-status,#settings-notice{grid-column:1/-1;font-size:14px}
#bank-status{padding:12px;border-radius:12px;background:#f3f6ff;color:#334875}
#settings-notice,.credentials .auth-error{color:#ad2342}
#settings-notice:empty,.auth-error:empty{display:none}
.dialog p{margin:12px 0;font-size:14px}
.pair-scanner{position:relative;width:100%;max-height:43vh;aspect-ratio:4/3;background:#161d43;overflow:hidden;margin-bottom:14px;border-radius:16px}
.pair-scanner video{width:100%;height:100%;object-fit:cover;display:block}
.pair-reticle{position:absolute;inset:12% 20%;border:3px solid #8ef8df;border-radius:15px;box-shadow:0 0 0 220px #0b1b4644;pointer-events:none}
.pair-scanner-caption{position:absolute;bottom:10px;left:8px;right:8px;text-align:center;color:white;background:#0a1837dd;padding:6px;border-radius:10px;font-size:13px;pointer-events:none}
.login{z-index:9;background:linear-gradient(145deg,#edf5ff,#f8faff 60%,#ebf9f9)}
.login-box{width:min(100%,880px);display:grid;grid-template-columns:1fr 1fr;padding:0}
.welcome{background:var(--wash);display:flex;flex-direction:column;justify-content:center;align-items:center;gap:30px;padding:32px 22px}
.welcome .brand{font-size:32px}
.welcome .classroom{width:100%}
.credentials{padding:36px;min-width:0;align-self:center}
.credentials h2{font-size:28px;outline:none}
.credentials p{font-size:14px;margin-top:8px;text-wrap:pretty}
.credentials label{margin-top:18px}
.credentials small{display:block;margin-top:5px;line-height:1.4;text-wrap:balance}
.credentials .primary{width:100%;margin-top:22px;min-height:48px}
.credentials input[aria-invalid="true"]{border-color:#b42d49}
.credentials .auth-switch{display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap}
.auth-switch button{color:#3441c3;padding:0 4px;background:transparent;font-weight:700}
.auth-switch button:hover{text-decoration:underline}
.secret{position:relative}
.secret input{padding-right:48px}
.reveal{position:absolute;right:1px;top:1px;background:transparent;color:var(--muted);width:44px;padding:0}
.reveal[aria-pressed="true"]{color:var(--blue);background:var(--pale)}
@media(max-width:960px){
  .app{gap:16px;padding-inline:max(16px,env(safe-area-inset-left)) max(16px,env(safe-area-inset-right))}
  .hero,.stats{padding:24px}.hero .classroom{right:1%}
  .stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .history-top{gap:8px;padding:14px}#history-back{padding-inline:12px}
  .history-top h2{font-size:20px}#search{width:210px}
}
@media(max-width:740px){
  .login-box{display:block;max-width:420px}
  .welcome{padding:16px 24px;flex-direction:row;justify-content:space-between;gap:0}
  .welcome .brand{font-size:25px}.welcome .classroom{width:40%}
  .credentials{padding:22px 22px 14px}.credentials h2{font-size:24px}
  .credentials label{margin-top:13px}
  .credentials .primary{margin-top:18px}
  .credentials .auth-switch{margin-top:4px}
  .welcome{padding-block:12px}
  .subtitle,.desktop,#qr-shortcut span{display:none}
  .brand{font-size:21px;gap:7px}.brand svg{width:34px;height:34px}
  .account-actions{gap:7px}
  #qr-shortcut{padding:0;width:44px}
  #account-name{max-width:110px;padding-inline:10px 28px}
  .account-menu:after{right:12px}
  .app{gap:14px;padding:max(14px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
  .bar{margin:0;padding-inline:3px}
  .card,.dialog{border-radius:19px}
  .hero{padding:18px}
  .hero .classroom{width:45%;right:0;top:49%}
  .hero:has(#watch-reason:not([hidden])) .classroom{top:40%}
  .summary{max-width:none}
  .status{font-size:13px;gap:10px}.badge{font-size:12px;padding:5px 10px}
  .countdown{margin-top:14px;width:55%;font-size:13px;line-height:1.4}
  #timer-value{font-size:40px;letter-spacing:-1px}
  #idle-title{font-size:24px;width:56%;margin:22px 0;letter-spacing:-.4px}
  #toggle-controls{margin-top:16px;font-size:14px;padding-inline:13px}
  #watch-reason,#notice:not(:empty){max-width:100%;background:#ffffffde;padding:7px;border-radius:10px;margin-bottom:9px}
  h2{font-size:18px;letter-spacing:-.4px}
  .stats{padding:18px 14px}
  #stats-total{font-size:13px}
  #view-history{font-size:14px;padding-inline:12px;gap:6px}
  .stats-grid{gap:10px;margin:16px 0 10px}
  .stat-subject{padding:12px;border-radius:13px}.stat-title{font-size:12.5px;gap:6px}
  .symbol{width:28px;height:28px;border-radius:9px}.symbol .icon{width:18px;height:18px}
  .numbers{margin:9px 0 6px}.numbers strong{font-size:21px}.numbers span{font-size:13px}
  .numbers{flex-wrap:wrap;column-gap:5px}.numbers strong{overflow-wrap:anywhere}
  .track{height:6px}#stats-note{display:block;font-size:12px}
  .app.in-history{gap:10px}
  .app.in-history .hero{padding:8px 12px}
  .in-history .summary{gap:8px}
  .in-history .countdown{width:auto}
  .in-history #timer-value{font-size:20px}
  .in-history #tv-info{display:none}
  .in-history #toggle-controls{font-size:0;gap:0;padding:0;width:44px}
  .history-top{padding:12px;gap:9px}.history-top h2{font-size:18px}
  #history-back{padding:0;width:44px}
  .tools{width:100%}#search{width:100%;height:44px}
  .pager{padding:10px 12px;font-size:13px;gap:6px}
  .pager-ctrl{gap:5px;flex-wrap:wrap;margin-left:auto}
  .pager-ctrl select{padding:0 4px;max-width:100px}
  table,tbody{display:block}
  thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
  tbody tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:10px 14px;padding:14px 16px;border-bottom:1px solid var(--line)}
  td{display:block;border:0;padding:0;font-size:14px}
  td:first-child{grid-column:1/-1;font-weight:650}
  td:not(:first-child):before{content:attr(data-label);display:block;font-size:12px;font-weight:500;color:var(--muted);margin-bottom:3px}
  .dialog{padding:18px}
  .form,.buttons{gap:12px 10px}.form label{font-size:13px}
  .form button,.buttons button{font-size:14px;padding-inline:8px}.menu-link{padding-inline:12px;gap:8px;font-size:14px}
}
@media(max-width:374px){
  #account-name{max-width:82px}
  .stats{padding-inline:11px}.stat-title{font-size:12px}.stat-subject{padding:9px}
  .stat-title .symbol{width:25px;height:25px}.numbers strong{font-size:18px}
  .welcome .brand{font-size:21px}.credentials{padding:20px}
  #view-history{padding:8px}#view-history .icon{display:none}
}
@media(max-height:510px){
  .welcome{padding:10px 18px}.welcome .classroom{display:none}
  .app.in-history{padding-block:6px;gap:6px}
  .history{min-height:260px}.history-top,.pager{padding-block:7px}
}
</style>
<script src="/jsqr.js" defer></script><script src="/control.js" defer></script></head>
<body>
<main class="app">
  <header class="bar">
    <h1>${brand}<span class="subtitle">Điều khiển TV</span></h1>
    <div class="account-actions">
      <button type="button" id="qr-shortcut" title="Quét QR liên kết TV" aria-label="Quét QR liên kết TV">${icon("qr")}<span>Liên kết TV</span></button>
      <div class="account-menu">
        <button type="button" id="account-name" title="Tùy chọn tài khoản" aria-expanded="false" aria-controls="logout-panel">Đăng nhập</button>
        <div id="logout-panel" hidden><button id="logout" class="stop" type="button">Đăng xuất</button></div>
      </div>
    </div>
  </header>
  <section class="card hero" aria-label="Trạng thái TV">
    ${classroom}
    <div class="summary">
      <div class="status">
        <span class="badge"><i id="dot" class="dot"></i><span id="connection">Đang kiểm tra kết nối…</span></span>
        <span id="tv-info"></span>
      </div>
      <div class="countdown" id="countdown" hidden role="timer" aria-live="off">
        <strong id="timer-value">05:00</strong><span id="timer-label">Đang chờ YouTube</span>
      </div>
      <h2 id="idle-title">Điều khiển TV</h2>
      <p id="watch-reason" hidden role="status" aria-live="polite"></p>
      <button type="button" class="primary" id="toggle-controls" aria-controls="control-panel" aria-expanded="false" aria-label="Mở menu StudyTV" title="Menu StudyTV">${icon("sliders")} Điều khiển TV</button>
      <span id="notice" role="status" aria-live="polite"></span>
    </div>
  </section>
  <section class="card stats" id="overview-stats" aria-labelledby="stats-title">
    <div class="stats-head">
      <div><h2 id="stats-title">Kết quả theo môn</h2><span id="stats-total">0/0 câu đúng</span></div>
      <button id="view-history" type="button" class="minor">${icon("history")} Lịch sử<span class="desktop">trả lời</span></button>
    </div>
    <div class="stats-grid" id="stats-grid">
      ${subjects.map(([subject, symbol], i) => `<div class="stat-subject">
        <div class="stat-title"><span class="symbol">${icon(symbol)}</span>${subject}</div>
        <div class="numbers"><strong id="stat-${i}">0/0</strong><span id="percent-${i}"></span></div>
        <div class="track" aria-hidden="true"><span id="bar-${i}"></span></div>
      </div>`).join("")}
    </div>
    <small id="stats-note">Tính cả những câu đã hiển thị nhưng chưa trả lời.</small>
  </section>
  <section class="card history" id="history-section" hidden>
    <div class="history-top">
      <button id="history-back" class="minor" type="button" aria-label="Về tổng quan">${icon("left")}<span class="desktop">Tổng quan</span></button>
      <h2 id="history-title">Lịch sử trả lời</h2>
      <div class="tools"><input type="search" id="search" placeholder="Tìm câu hỏi, câu trả lời…" aria-label="Tìm kiếm lịch sử">
      <button id="refresh" class="minor" type="button" aria-label="Làm mới">${icon("refresh")}</button></div>
    </div>
    <div class="scroller" id="table-scroller" role="region" aria-label="Bảng lịch sử trả lời" tabindex="0">
      <table aria-labelledby="history-title">
        <thead><tr><th scope="col">Câu hỏi</th><th scope="col">Câu trả lời</th><th scope="col">Đáp án</th>
          <th scope="col">Thời gian trả lời</th><th scope="col" aria-label="Thời gian hệ thống của câu hỏi">Thời điểm hỏi</th></tr></thead>
        <tbody id="rows"><tr><td colspan="5" class="empty">Đang tải lịch sử…</td></tr></tbody>
      </table>
    </div>
    <div class="pager"><span id="count">0 câu</span><div class="pager-ctrl">
      <select id="size" aria-label="Số dòng mỗi trang"><option value="10">10 dòng</option><option value="20" selected>20 dòng</option><option value="50">50 dòng</option></select>
      <button id="prev" class="minor" type="button" aria-label="Trang trước">${icon("left")}</button>
      <span id="page-label">1 / 1</span>
      <button id="next" class="minor" type="button" aria-label="Trang sau">${icon("right")}</button>
    </div></div>
  </section>
</main>
<div id="control-backdrop" class="control-backdrop" hidden aria-hidden="true"></div>
<section class="dialog control-pop" id="control-panel" hidden role="dialog" aria-modal="true" aria-labelledby="menu-title">
  <div class="pop-head"><h2 id="menu-title">Menu StudyTV</h2><button class="minor" id="close-controls" aria-label="Đóng menu" type="button">${icon("close")}</button></div>
  <div id="menu-main" class="menu-list">
    <button id="menu-settings" class="menu-link" type="button">${icon("sliders")}Cài đặt buổi học ${icon("right")}</button>
    <button id="menu-pair" class="menu-link" type="button">${icon("qr")}Liên kết TV bằng QR ${icon("right")}</button>
    <button id="menu-history" class="menu-link" type="button">${icon("history")}Lịch sử trả lời ${icon("right")}</button>
    <button id="menu-update" class="menu-link" type="button" disabled aria-disabled="true" title="Chức năng cập nhật TV chưa khả dụng">${icon("update")}Cập nhật TV <small>Chưa khả dụng</small></button>
  </div>
  <div id="settings-pane" hidden>
    <button id="back-menu" class="minor" type="button">${icon("left")} Quay lại menu</button>
    <div class="form">
      <div><label for="minutes">Thời gian (phút)</label><input id="minutes" type="number" min="1" max="180" inputmode="numeric" value="5"></div>
      <div><label for="questions">Số câu cần đúng</label><input id="questions" type="number" min="1" max="30" inputmode="numeric" value="5"></div>
      <div><label for="study-grade">Lớp</label><select id="study-grade" aria-label="Lớp học"><option value="1">Lớp 1</option><option value="2">Lớp 2</option><option value="3" selected>Lớp 3</option><option value="4">Lớp 4</option><option value="5">Lớp 5</option></select></div>
      <div><label for="study-level">Độ khó</label><select id="study-level" aria-label="Độ khó"><option value="medium" selected>Vừa</option><option value="hard">Khó</option><option value="very-hard">Rất khó</option></select></div>
      <small id="bank-status" role="status" aria-live="polite">Mặc định: Lớp 3 · Vừa</small>
      <p id="settings-notice" role="status" aria-live="polite"></p>
      <button id="start" class="primary" type="button">${icon("start")}Bắt đầu</button>
      <button id="stop" class="stop" type="button">${icon("stop")}Dừng</button>
    </div>
  </div>
</section>
<div class="overlay" id="pair-overlay" hidden>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="pair-title">
    <h2 id="pair-title">Liên kết TV</h2>
    <p>Quét mã QR trên TV để liên kết với tài khoản đang đăng nhập.</p>
    <div id="pair-scanner" class="pair-scanner" hidden>
      <video id="pair-video" autoplay muted playsinline hidden></video>
      <div class="pair-reticle" aria-hidden="true"></div>
      <div class="pair-scanner-caption">Đưa mã QR vào khung</div>
    </div>
    <label for="pair-code">Hoặc nhập mã 32 ký tự bên dưới QR</label>
    <input id="pair-code" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="32" placeholder="Mã liên kết trên TV">
    <p id="pair-message" role="status" aria-live="polite"></p>
    <div class="buttons"><button class="minor" id="pair-close" type="button">Đóng</button><button class="primary" id="pair-submit" type="button">Xác nhận mã</button></div>
  </div>
</div>
<div class="overlay login" id="login-overlay">
  <div class="login-box" role="dialog" aria-modal="true" aria-labelledby="login-title">
    <div class="welcome">
      ${brand}
      ${classroom}
    </div>
    <form class="credentials" id="login-form" method="post" aria-labelledby="login-title" novalidate>
      <h2 id="login-title" tabindex="-1">Đăng nhập</h2>
      <p>Điều khiển TV và xem kết quả học của con.</p>
      <label for="username">Tên đăng nhập</label>
      <input id="username" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" placeholder="Nhập tên đăng nhập" required>
      <label for="password">Mật khẩu</label>
      <div class="secret">
        <input id="password" name="password" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu" required>
        <button class="reveal" type="button" aria-label="Hiện mật khẩu" aria-pressed="false" aria-controls="password">${icon("eye")}</button>
      </div>
      <p class="auth-error" id="login-error" role="alert" tabindex="-1"></p>
      <button class="primary" id="login-button" type="submit">Đăng nhập</button>
      <p class="auth-switch">Chưa có tài khoản? <button id="toggle-register" aria-controls="register-form" type="button">Tạo tài khoản</button></p>
    </form>
    <form class="credentials" id="register-form" method="post" aria-labelledby="register-title" novalidate hidden>
      <h2 id="register-title" tabindex="-1">Tạo tài khoản</h2>
      <label for="register-username">Tên đăng nhập</label>
      <input id="register-username" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" aria-describedby="username-hint" placeholder="Ví dụ: minh_anh" required>
      <small id="username-hint">3–24 ký tự (a–z, 0–9, _). Bắt đầu bằng chữ cái.</small>
      <label for="register-password">Mật khẩu</label>
      <div class="secret">
        <input id="register-password" name="password" type="password" autocomplete="new-password" aria-describedby="password-hint" placeholder="Tạo mật khẩu" required>
        <button class="reveal" type="button" aria-label="Hiện mật khẩu" aria-pressed="false" aria-controls="register-password">${icon("eye")}</button>
      </div>
      <small id="password-hint">10–128 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.</small>
      <label for="confirm-password">Xác nhận mật khẩu</label>
      <div class="secret">
        <input id="confirm-password" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu" required>
        <button class="reveal" type="button" aria-label="Hiện mật khẩu xác nhận" aria-pressed="false" aria-controls="confirm-password">${icon("eye")}</button>
      </div>
      <p class="auth-error" id="register-error" role="alert" tabindex="-1"></p>
      <button class="primary" id="register-button" type="submit">Đăng ký</button>
      <p class="auth-switch">Đã có tài khoản? <button id="back-login" aria-controls="login-form" type="button">Đăng nhập</button></p>
    </form>
  </div>
</div>
</body></html>`;

export const CONTROL_JS = String.raw`"use strict";
(function(){
var id=function(x){return document.getElementById(x);};
var token=sessionStorage.getItem("studytv_token")||"";
var page=1,size=20,pages=1,search="",busy=false;

var app=document.querySelector(".app");
function lockBackground(){
 app.inert=!id("login-overlay").hidden||!id("control-panel").hidden||!id("pair-overlay").hidden;
}
function levelName(level){
 return level==="very-hard"?"Rất khó":level==="hard"?"Khó":"Vừa";
}
var pairStream=null,pairScanning=false,pairFrame=0,pairBusy=false;
function pairNotice(message,bad){
 id("pair-message").textContent=message||"";
 id("pair-message").style.color=bad?"#b52f45":"#315e47";
}
function parsePairCode(input){
 var value=String(input||"").trim();
 if(/^STUDYTV:/i.test(value))value=value.slice(8);
 else if(/^https?:\/\//i.test(value)){
  var match=/^https:\/\/study\.linhsumi\.io\.vn\/\?(?:pair|tvPair)=([0-9a-f]{32})$/i.exec(value);
  if(!match)return "";
  value=match[1];
 }
 value=value.toLowerCase();
 return /^[0-9a-f]{32}$/.test(value)?value:"";
}
function stopPairCamera(){
 pairScanning=false;
 if(pairFrame){cancelAnimationFrame(pairFrame);pairFrame=0;}
 if(pairStream){pairStream.getTracks().forEach(function(track){track.stop();});pairStream=null;}
 id("pair-video").pause();id("pair-video").srcObject=null;id("pair-video").hidden=true;id("pair-scanner").hidden=true;
}
function closePair(){
 stopPairCamera();id("pair-overlay").hidden=true;id("pair-code").value="";
 pairNotice("");pairBusy=false;
 lockBackground();
 id("qr-shortcut").focus({preventScroll:true});
}
function openPair(){
 if(!token){loginScreen("Đăng nhập Dashboard trước khi liên kết TV");return;}
 setControlsOpen(false);
 id("pair-overlay").hidden=false;
 lockBackground();id("pair-close").focus({preventScroll:true});
 pairNotice("Đang mở camera quét QR trên TV...");
 // Call getUserMedia directly inside the user's click handler (required by Safari).
 startPairCamera();
}
async function approvePair(raw){
 if(pairBusy)return;
 var code=parsePairCode(raw);
 if(!code){pairNotice("Mã QR không hợp lệ. Hãy quét QR do StudyTV hiển thị.",true);return;}
 pairBusy=true;
 stopPairCamera();
 id("pair-code").value=code;
 id("pair-submit").disabled=true;
 pairNotice("Đã nhận QR StudyTV. Đang liên kết với tài khoản...");
 try{
  var result=await api("auth/tv-pair/approve","POST",{code:code});
  pairNotice("✓ Liên kết thành công với "+result.username+"! TV sẽ tự đăng nhập.");
  notice("Đã xác nhận liên kết, đang chờ TV kết nối...");
  id("pair-code").value="";
  loadStatus();
 }catch(e){pairNotice("Đã nhận QR nhưng liên kết thất bại: "+e.message+". Quét lại để thử tiếp.",true);}
 finally{
  pairBusy=false;id("pair-submit").disabled=false;
 }
}
async function startPairCamera(){
 if(pairScanning||pairBusy)return;
 if(!token){loginScreen("Phiên đăng nhập đã hết hạn");return;}
 var decoder=typeof window.jsQR==="function"?window.jsQR:null;
 if(!decoder){
  pairNotice("Chưa tải được bộ đọc QR. Tải lại Dashboard hoặc nhập mã dự phòng.",true);return;
 }
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
  pairNotice("Trình duyệt không hỗ trợ Camera. Có thể nhập mã dự phòng.",true);return;
 }
 try{
  pairNotice("Đang yêu cầu quyền Camera...");
  pairStream=await navigator.mediaDevices.getUserMedia({
   video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false
  });
  if(id("pair-overlay").hidden){stopPairCamera();return;}
  var video=id("pair-video");
  video.hidden=false;id("pair-scanner").hidden=false;
  video.srcObject=pairStream;
  await video.play();
  pairScanning=true;
  pairNotice("Đang nhận diện QR… Giữ mã QR trên TV rõ nét trong khung.");
  var canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
  var lastFrame=0;
  function scanFrame(now){
   if(!pairScanning||id("pair-overlay").hidden)return;
   pairFrame=requestAnimationFrame(scanFrame);
   if(video.readyState<2||now-lastFrame<170)return;
   lastFrame=now;
   try{
    var w=640,h=Math.max(1,Math.round(video.videoHeight*w/Math.max(1,video.videoWidth)));
    canvas.width=w;canvas.height=h;
    ctx.drawImage(video,0,0,w,h);
    var pixels=ctx.getImageData(0,0,w,h);
    var result=decoder(pixels.data,w,h,{inversionAttempts:"attemptBoth"});
    if(result){
     var code=parsePairCode(result.data);
     if(code){stopPairCamera();approvePair(code);return;}
     pairNotice("Đã đọc QR khác. Hãy quét mã QR do TV StudyTV hiển thị.",true);
    }
   }catch(e){pairNotice("Lỗi bộ đọc QR: "+e.message+". Có thể nhập mã dự phòng.",true);}
  }
  pairFrame=requestAnimationFrame(scanFrame);
 }catch(e){
  stopPairCamera();
  pairNotice("Không thể quét ("+(e.name||"lỗi")+"). Cho phép Camera hoặc nhập mã dự phòng.",true);
 }
}

var tvOnline=false,lastTvStatus=null,pendingCommand=null,pendingBank=null,bankBusy=false;
function showMenuMain(){
 id("menu-main").hidden=false;
 id("settings-pane").hidden=true;
 id("menu-title").textContent="Menu StudyTV";
}
function showSettings(){
 id("menu-main").hidden=true;
 id("settings-pane").hidden=false;
 id("menu-title").textContent="Cài đặt buổi học";
 id("settings-notice").textContent="";
 id("back-menu").focus({preventScroll:true});
}
function showHistory(){
 app.classList.add("in-history");
 app.scrollTop=0;
 id("overview-stats").hidden=true;
 id("history-section").hidden=false;
 setControlsOpen(false);
 id("history-back").focus({preventScroll:true});
 loadHistory();
}
function showOverview(){
 app.classList.remove("in-history");
 id("history-section").hidden=true;
 id("overview-stats").hidden=false;
 id("view-history").focus({preventScroll:true});
}
function setControlsOpen(open){
 id("control-panel").hidden=!open;
 id("control-backdrop").hidden=!open;
 lockBackground();
 id("toggle-controls").setAttribute("aria-expanded",open?"true":"false");
 id("toggle-controls").setAttribute("aria-label",open?"Đóng menu StudyTV":"Mở menu StudyTV");
 if(open){
  showMenuMain();
  // Never focus a text field automatically: iPhone Safari may zoom or open keyboard.
  id("close-controls").focus({preventScroll:true});
 }else{
  if(document.activeElement&&id("control-panel").contains(document.activeElement))
   document.activeElement.blur();
  id("toggle-controls").focus({preventScroll:true});
 }
}
async function loadStats(){
 if(!token)return;
 try{
  var result=await api("stats");
  var items=Array.isArray(result.items)?result.items:[];
  for(var i=0;i<4;i++){
   var item=items.find(function(x){return Number(x.subject)===i;})||{};
   var correct=Number(item.correct)||0,asked=Number(item.asked)||0;
   var percent=asked>0?Math.max(0,Math.min(100,Math.round(100*correct/asked))):0;
   id("stat-"+i).textContent=correct+"/"+asked;
   id("percent-"+i).textContent=asked>0?percent+"%":"";
   id("bar-"+i).style.width=percent+"%";
  }
  id("stats-total").textContent=(Number(result.totalCorrect)||0)+"/"+(Number(result.totalAsked)||0)+" câu đúng";
  id("stats-note").textContent="Tính cả những câu đã hiển thị nhưng chưa trả lời, từ StudyTV v1.0.5.";
 }catch(e){id("stats-note").textContent="Không tải được thống kê: "+e.message;}
}
function notice(s,bad){
 id("notice").textContent=s||"";id("notice").style.color=bad?"#a11938":"#33476d";
 id("settings-notice").textContent=bad?s:"";
}
var loginForm=id("login-form"),registerForm=id("register-form");
function clearAuthError(form){
 form.querySelector(".auth-error").textContent="";
 form.querySelectorAll("[aria-invalid]").forEach(function(input){input.removeAttribute("aria-invalid");input.removeAttribute("aria-errormessage");});
}
function resetAuthForms(){
 [loginForm,registerForm].forEach(function(form){
  form.reset();
  clearAuthError(form);
  form.querySelectorAll(".reveal").forEach(function(button){
   id(button.getAttribute("aria-controls")).type="password";
   button.setAttribute("aria-pressed","false");
  });
 });
}
function showAuthForm(signup){
 resetAuthForms();
 loginForm.hidden=signup;
 registerForm.hidden=!signup;
 var title=signup?"register-title":"login-title";
 var dialog=document.querySelector(".login-box");
 dialog.setAttribute("aria-labelledby",title);
 dialog.scrollTop=0;
 id(title).focus({preventScroll:true});
}
function loginScreen(msg){
 if(!id("pair-overlay").hidden)closePair();
 if(!id("control-panel").hidden)setControlsOpen(false);
 id("login-overlay").hidden=false;lockBackground();
 id("account-name").textContent="Đăng nhập";
 setAccountPopup(false);
 showAuthForm(false);
 id("login-error").textContent=msg||"";
}
async function readJsonResponse(response){
 var type=(response.headers.get("content-type")||"").toLowerCase();
 if(!type.includes("application/json"))
  throw Error("Máy chủ đang gặp lỗi (HTTP "+response.status+"). Phản hồi không phải JSON.");
 try{return await response.json();}
 catch(e){throw Error("Phản hồi máy chủ không hợp lệ (HTTP "+response.status+").");}
}
async function api(path,method,body){
 var requestToken=token;
 var opts={method:method||"GET",headers:requestToken?{"Authorization":"Bearer "+requestToken}:{}};
 if(body!==undefined){opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body);}
 var r=await fetch("/api/"+path,opts);
 var data=await readJsonResponse(r);
 if(r.status===401&&requestToken&&token===requestToken&&!path.startsWith("auth/login")&&!path.startsWith("auth/register")){
  token="";sessionStorage.removeItem("studytv_token");loginScreen("Phiên đăng nhập đã hết hạn");
  throw Error("Phiên đăng nhập đã hết hạn");
 }
 if(!r.ok)throw Error(data.error||("HTTP "+r.status));
 return data;
}
function formatClock(seconds){
 var total=Math.max(0,Math.floor(seconds)),m=Math.floor(total/60),s=total%60;
 return String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");
}
function drawCountdown(){
 var box=id("countdown"),reason=id("watch-reason"),s=lastTvStatus;
 reason.hidden=true;reason.textContent="";
 id("idle-title").textContent=pendingCommand?"Đang chờ xác nhận":tvOnline?"Sẵn sàng học":"Kết nối TV để bắt đầu";
 if(!tvOnline||!s||!s.enabled||pendingCommand){box.hidden=true;return;}
 box.hidden=false;
 var remaining=Math.max(0,Math.floor(Number(s.remainingSeconds)||0));
 // TV probes playback every 5 seconds. Interpolate only while it reports PLAYING.
 if(s.phase==="waiting"&&s.watching&&Number.isFinite(Number(s.at))){
  var elapsed=Math.max(0,Math.min(5,Math.floor((Date.now()-Number(s.at))/1000)));
  remaining=Math.max(0,remaining-elapsed);
 }
 id("timer-value").textContent=formatClock(remaining);
 id("timer-label").textContent=s.phase==="quiz"?"Đang làm bài trắc nghiệm":
  s.watching?"YouTube đang phát · thời gian còn lại ước tính":"Đang chờ YouTube phát";
 if(s.phase==="waiting"&&!s.watching){
  var why=String(s.watchReason||"TV chưa gửi thông tin phát video").trim();
  var stale=Date.now()-Number(s.at||0)>20000;
  reason.textContent=(stale?"Chưa có trạng thái mới từ TV. ":"Tạm dừng: ")+why;
  reason.hidden=false;
 }
}
async function loadStatus(){
 if(!token)return;
 try{
  var v=await api("status"),s=v.lastTvStatus||null;
  tvOnline=!!v.online;
  if(!tvOnline)lastTvStatus=null;
  else if(s&&(!lastTvStatus||Number(s.at)>=Number(lastTvStatus.at||0)))lastTvStatus=s;
   if(!bankBusy){id("study-grade").value=String(v.selectedGrade||3);id("study-level").value=v.selectedLevel||"medium";}
   var label="Lớp "+(v.selectedGrade||3)+" · "+levelName(v.selectedLevel);
   var ackBank=v.lastAck||{};
   if(pendingBank&&ackBank.id===pendingBank.id&&Number(ackBank.at)>=pendingBank.sentAt){
     id("bank-status").textContent=ackBank.success?"✓ TV đã chọn "+label:"TV từ chối bộ câu hỏi. Hãy cập nhật APK mới.";
     pendingBank=null;
   }else if(pendingBank) id("bank-status").textContent=tvOnline?"Đang chờ TV xác nhận "+label:"Đã lưu "+label+" · TV sẽ áp dụng khi online";
   else id("bank-status").textContent=label+(tvOnline?" · TV đã kết nối":" · TV chưa kết nối");
  id("dot").className="dot "+(tvOnline?"on":"off");
  id("connection").textContent=tvOnline?"TV đã kết nối":"TV ngoại tuyến";
  id("tv-info").textContent=label;
  if(pendingCommand){
   var ack=v.lastAck||{};
   if(ack.id===pendingCommand.id){
    if(!ack.success){
      notice("TV từ chối lệnh "+pendingCommand.name,true);
      pendingCommand=null;
    }else if(pendingCommand.name!=="start"||
      (s&&s.enabled&&Number(s.at)>=Number(ack.at))){
      notice(pendingCommand.name==="stop"?"TV đã xác nhận dừng":"TV đã bắt đầu chu kỳ mới");
      pendingCommand=null;
    }
   }
   if(pendingCommand&&Date.now()-pendingCommand.sentAt>15000)
     notice("Đang chờ TV xác nhận lệnh...",true);
  }
  drawCountdown();
 }catch(e){
  id("dot").className="dot off";id("connection").textContent="Không tải được trạng thái";
  id("idle-title").textContent="Chưa có trạng thái TV";id("tv-info").textContent="";
  if(e.message!=="Unauthorized")notice(e.message,true);
 }
}
function empty(msg){
 var r=document.createElement("tr"),c=document.createElement("td");
 c.colSpan=5;c.className="empty";c.textContent=msg;r.appendChild(c);id("rows").replaceChildren(r);
}
function date(v){
 if(!v)return "—";
 return new Date(v).toLocaleString("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false});
}
function seconds(v){
 if(!Number.isFinite(Number(v))||Number(v)<0)return "—";
 return (Number(v)/1000).toLocaleString("vi-VN",{maximumFractionDigits:1})+" giây";
}
async function loadHistory(){
 if(!token)return;
 try{
  var v=await api("history?page="+page+"&pageSize="+size+"&search="+encodeURIComponent(search));
  pages=Math.max(1,Number(v.pages)||1);
  if(page>pages){page=pages;return loadHistory();}
  var rows=id("rows");rows.replaceChildren();
  for(var item of (v.items||[])){
   var tr=document.createElement("tr");
   var cols=[item.question||"—",item.answer||"—",item.correctAnswer||"—",seconds(item.responseMs),date(item.askedAt)];
   var labels=["Câu hỏi","Câu trả lời","Đáp án","Thời gian trả lời","Thời điểm hỏi"];
   cols.forEach(function(value,index){
     var cell=document.createElement("td");
     cell.textContent=value;cell.dataset.label=labels[index];
     if(index===1)cell.className=item.isCorrect?"correct":"wrong";
     tr.appendChild(cell);
   });
   rows.appendChild(tr);
  }
  if(!(v.items||[]).length)empty("Chưa có câu trả lời phù hợp.");
  var total=Number(v.total)||0,from=total?(page-1)*size+1:0,to=Math.min(total,page*size);
  id("count").textContent=from+"–"+to+" / "+total+" câu";
  id("page-label").textContent=page+" / "+pages;
  id("prev").disabled=page<=1;id("next").disabled=page>=pages;
 }catch(e){empty("Không tải được lịch sử: "+e.message);}
}
async function command(name){
 if(busy||!token)return;
 var body={};
 if(name==="start"){
  var m=Number(id("minutes").value),q=Number(id("questions").value);
  if(!Number.isInteger(m)||m<1||m>180)return notice("Chọn thời gian từ 1 đến 180 phút.",true);
  if(!Number.isInteger(q)||q<1||q>30)return notice("Chọn số câu cần đúng từ 1 đến 30.",true);
  body={minutes:m,questions:q};
 }
 busy=true;id("start").disabled=true;id("stop").disabled=true;notice("Đang gửi lệnh...");
 try{var r=await api(name,"POST",body);
  pendingCommand=r.accepted?{name:name,id:r.id,sentAt:Date.now()}:null;
  notice(r.accepted?"Lệnh đã gửi, chờ TV xác nhận":"Lệnh đã được nhận");
  drawCountdown();setControlsOpen(false);await loadStatus();}
 catch(e){notice("Lỗi: "+e.message,true);}
 finally{busy=false;id("start").disabled=false;id("stop").disabled=false;}
}
async function changeBank(){
 if(bankBusy||!token)return;
 var grade=Number(id("study-grade").value),level=id("study-level").value,sentAt=Date.now();
 bankBusy=true;id("study-grade").disabled=true;id("study-level").disabled=true;
 id("bank-status").textContent="Đang lưu lựa chọn...";
 try{
  var r=await api("banks/select","POST",{grade:grade,level:level});
  pendingBank={id:r.ackId,sentAt:sentAt};
  id("bank-status").textContent=r.tvOnline?"Đã gửi tới TV, chờ xác nhận...":"Đã lưu, sẽ đồng bộ khi TV online";
  await loadStatus();
 }catch(e){id("bank-status").textContent="Lỗi chọn bộ câu hỏi: "+e.message;}
 finally{bankBusy=false;id("study-grade").disabled=false;id("study-level").disabled=false;}
}
function invalidAuth(form,input,message){
 form.querySelector(".auth-error").textContent=message;
 input.setAttribute("aria-invalid","true");
 input.setAttribute("aria-errormessage",form.querySelector(".auth-error").id);
 input.focus();
}
function setAuthBusy(form,busy){
 form.setAttribute("aria-busy",String(busy));
 form.querySelectorAll("button").forEach(function(b){b.disabled=busy;});
 form.querySelectorAll("input").forEach(function(input){input.readOnly=busy;});
 var submit=form.querySelector("button[type=submit]");
 submit.textContent=form===registerForm?(busy?"Đang tạo tài khoản…":"Đăng ký"):(busy?"Đang đăng nhập…":"Đăng nhập");
}
async function submitAuth(event){
 event.preventDefault();
 var form=event.currentTarget,signup=form===registerForm;
 if(form.hidden||id("login-overlay").hidden||form.getAttribute("aria-busy")==="true")return;
 clearAuthError(form);
 var user=form.elements.username,pass=form.elements.password;
 var username=user.value.trim().toLowerCase(),password=pass.value;
 if(!username)return invalidAuth(form,user,"Hãy nhập tên đăng nhập.");
 if(signup&&!/^[a-z][a-z0-9_]{2,23}$/.test(username))
  return invalidAuth(form,user,"Tên đăng nhập chưa đúng định dạng.");
 if(!password)return invalidAuth(form,pass,"Hãy nhập mật khẩu.");
 if(signup){
  if(password.length<10||password.length>128||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||
     !/[0-9]/.test(password)||!/[^A-Za-z0-9]/.test(password))
   return invalidAuth(form,pass,"Mật khẩu chưa đủ các yêu cầu ở trên.");
  if(id("confirm-password").value!==password)
   return invalidAuth(form,id("confirm-password"),"Mật khẩu xác nhận không khớp.");
 }
 var created=false;
 setAuthBusy(form,true);
 try{
  // Registration creates the account only. Use the same credentials for a browser session.
  if(signup){
   await api("auth/register","POST",{username:username,password:password});
   created=true;
  }
  var result=await api("auth/login","POST",{username:username,password:password});
  sessionStorage.setItem("studytv_token",result.token);
  token=result.token;
  id("account-name").textContent=result.user.username;
  resetAuthForms();
  id("login-overlay").hidden=true;lockBackground();
  id("account-name").focus({preventScroll:true});
 }catch(e){
  if(created){
   loginScreen("Tài khoản đã được tạo. Hãy đăng nhập để tiếp tục.");
   id("username").value=username;
  }else{
   form.querySelector(".auth-error").textContent=e.message;
   form.querySelector(".auth-error").focus();
  }
  return;
 }finally{setAuthBusy(form,false);}
 await Promise.all([loadStatus(),loadHistory(),loadStats()]);
}

function setAccountPopup(open){
 id("logout-panel").hidden=!open;
 id("account-name").setAttribute("aria-expanded",open?"true":"false");
}
id("account-name").addEventListener("click",function(event){
 event.stopPropagation();if(!token)return;
 setAccountPopup(id("logout-panel").hidden);
});
document.addEventListener("click",function(event){
 if(!event.target.closest(".account-menu"))setAccountPopup(false);
});
id("qr-shortcut").addEventListener("click",function(){
 setAccountPopup(false);
 openPair();
});
document.addEventListener("visibilitychange",function(){
 if(document.hidden)stopPairCamera();
});
id("toggle-controls").addEventListener("click",function(){setControlsOpen(id("control-panel").hidden);});
id("menu-settings").addEventListener("click",showSettings);
id("back-menu").addEventListener("click",function(){showMenuMain();id("menu-settings").focus({preventScroll:true});});
id("menu-history").addEventListener("click",showHistory);
id("view-history").addEventListener("click",showHistory);
id("history-back").addEventListener("click",showOverview);
id("close-controls").addEventListener("click",function(){setControlsOpen(false);});
id("control-backdrop").addEventListener("click",function(){setControlsOpen(false);});
document.addEventListener("keydown",function(e){
 if(e.key!=="Escape"||!id("login-overlay").hidden)return;
 if(!id("pair-overlay").hidden)closePair();
 else if(!id("control-panel").hidden)setControlsOpen(false);
 else if(!id("logout-panel").hidden){setAccountPopup(false);id("account-name").focus();}
});
id("menu-pair").addEventListener("click",openPair);
id("pair-close").addEventListener("click",closePair);
id("pair-submit").addEventListener("click",function(){approvePair(id("pair-code").value);});
id("pair-code").addEventListener("keydown",function(e){if(e.key==="Enter")approvePair(id("pair-code").value);});
[loginForm,registerForm].forEach(function(form){
 form.addEventListener("submit",submitAuth);
 form.addEventListener("input",function(){clearAuthError(form);});
});
document.querySelectorAll(".reveal").forEach(function(button){
 button.addEventListener("click",function(){
  var input=id(button.getAttribute("aria-controls"));
  var reveal=input.type==="password";
  input.type=reveal?"text":"password";
  button.setAttribute("aria-pressed",String(reveal));
 });
});
id("toggle-register").addEventListener("click",function(){showAuthForm(true);});
id("back-login").addEventListener("click",function(){showAuthForm(false);});
registerForm.addEventListener("keydown",function(event){
 if(event.key==="Escape"&&!id("back-login").disabled)showAuthForm(false);
});
id("logout").addEventListener("click",async function(){
 closePair();setAccountPopup(false);
 var old=token;
 token="";sessionStorage.removeItem("studytv_token");tvOnline=false;lastTvStatus=null;pendingCommand=null;showOverview();setControlsOpen(false);drawCountdown();id("account-name").textContent="Đăng nhập";loginScreen("");
 try{await fetch("/api/auth/logout",{method:"POST",headers:{"Authorization":"Bearer "+old}});}catch(e){}
});
id("study-grade").addEventListener("change",changeBank);
id("study-level").addEventListener("change",changeBank);
id("start").addEventListener("click",function(){command("start");});
id("stop").addEventListener("click",function(){command("stop");});
id("refresh").addEventListener("click",function(){loadStatus();loadHistory();loadStats();});
id("size").addEventListener("change",function(){size=Number(this.value)||20;page=1;id("table-scroller").scrollTop=0;loadHistory();});
id("prev").addEventListener("click",function(){if(page>1){page--;id("table-scroller").scrollTop=0;loadHistory();}});
id("next").addEventListener("click",function(){if(page<pages){page++;id("table-scroller").scrollTop=0;loadHistory();}});
var debounce;
id("search").addEventListener("input",function(){var val=this.value.trim().slice(0,100);clearTimeout(debounce);debounce=setTimeout(function(){search=val;page=1;id("table-scroller").scrollTop=0;loadHistory();},300);});
lockBackground();
if(token){
  setAuthBusy(loginForm,true);
  api("auth/me","GET").then(function(v){
    id("account-name").textContent=v.user.username;
    id("login-overlay").hidden=true;lockBackground();
    loadStatus();loadHistory();loadStats();
  }).catch(function(){token="";sessionStorage.removeItem("studytv_token");loginScreen("Phiên hết hạn, đăng nhập lại");})
    .finally(function(){setAuthBusy(loginForm,false);});
}else loginScreen("");
setInterval(function(){if(token)loadStatus();},5000);
setInterval(function(){if(token){loadHistory();loadStats();}},15000);
setInterval(drawCountdown,1000);
setInterval(function(){if(token&&pendingCommand)loadStatus();},2000);
})();
`;
