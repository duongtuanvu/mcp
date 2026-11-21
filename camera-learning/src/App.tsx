import React, {useCallback,useEffect,useState} from 'react';
import {account} from './api';
import type {ParentUser,Profile,Progress,Difficulty} from './types';
import {GRADES,LEVELS,SUBJECTS} from './game/rules.mjs';
import {GameScreen,type SessionResult} from './components/GameScreen';
type Screen='home'|'profile'|'progress'|'game'|'summary'|'security';
type AuthMode='login'|'register'|'recover';
const TEMP_PROFILE:Profile={id:'demo',name:'Nhà thám hiểm',grade:3,difficulty:'medium',subject:0};
function niceError(error:unknown){return error instanceof Error?error.message:'Có lỗi xảy ra, thử lại nhé.'}
function Icon({name}: {name:string}){const paths:Record<string,string>={sparkle:'✦',math:'✕',star:'★',play:'▶',trophy:'🏆',camera:'◎'};return <span aria-hidden="true">{paths[name]||name}</span>}
export default function App(){
 const [user,setUser]=useState<ParentUser|null>(null);
 const [profiles,setProfiles]=useState<Profile[]>([]);
 const [active,setActive]=useState<Profile|null>(null);
 const [screen,setScreen]=useState<Screen>('home');
 const [booting,setBooting]=useState(true);
 const [authMode,setAuthMode]=useState<AuthMode>('login');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [recoveryCode,setRecoveryCode]=useState('');
 const [result,setResult]=useState<SessionResult|null>(null);
 const [progress,setProgress]=useState<Progress|null>(null);
 const [editProfile,setEditProfile]=useState<Profile|null>(null);
 const [demo,setDemo]=useState(false);
 const refreshProfiles=useCallback(async()=>{const d=await account.profiles();setProfiles(d.profiles);return d.profiles},[]);
 useEffect(()=>{
  (async()=>{try{const r=await account.me();setUser(r.user);await refreshProfiles()}catch{ /* anonymous */ }finally{setBooting(false)}})();
 },[refreshProfiles]);
 const authComplete=async(u:ParentUser,code?:string)=>{setUser(u);if(code)setRecoveryCode(code);setError('');setDemo(false);await refreshProfiles();setScreen('home')};
 const logout=async()=>{try{await account.logout()}finally{setUser(null);setProfiles([]);setActive(null);setProgress(null);setError('');setDemo(false);setScreen('home')}};
 const openGame=(profile:Profile,isDemo=false)=>{setActive(profile);setDemo(isDemo);setResult(null);setScreen('game')};
 const gameDone=useCallback(async(value:SessionResult)=>{
  setResult(value);setScreen('summary');
  if(!active||demo)return;
  try{await account.saveResult({profileId:active.id,playId:value.playId,correct:value.correct,asked:value.asked,mistakes:value.mistakes,coins:value.coins,durationMs:value.durationMs})}
  catch(error){setError('Chưa lưu được tiến độ: '+niceError(error))}
 },[active,demo]);
 const viewProgress=async(profile:Profile)=>{
   setActive(profile);setError('');setProgress(null);setScreen('progress');
   try{const d=await account.progress(profile.id);setProgress(d)}catch(err){setError(niceError(err))}
 };
 if(booting)return <div className="boot"><div className="loader"/><h2>MONSTER MATH</h2><p>Đang khởi động thế giới phiêu lưu…</p></div>;
 if(screen==='game'&&active)return <GameScreen profile={active} onExit={()=>setScreen('home')} onDone={gameDone}/>;
 if(!user&&screen==='summary'&&result&&active)return <div className="boot demo-finish"><div className="summary-panel"><div className="summary-trophy">🏆</div><h1>Con đã chiến thắng!</h1><p>{result.correct}/{result.asked} câu đúng từ lần đầu · {result.coins} xu · {result.stars} sao</p><button className="btn btn-primary" onClick={()=>openGame(TEMP_PROFILE,true)}>Chơi thử lần nữa</button><button className="btn btn-outline" onClick={()=>{setScreen('home');setResult(null)}}>Đăng ký để lưu tiến độ</button></div></div>;
 if(!user)return <AuthScreen mode={authMode} setMode={setAuthMode} onSuccess={authComplete} onDemo={()=>openGame(TEMP_PROFILE,true)}/>;
 return <div className="app-shell">
  {recoveryCode&&<div className="recovery-overlay"><div className="recovery-dialog" role="dialog" aria-modal="true"><div className="recovery-icon">🔐</div><h2>Lưu mã khôi phục của phụ huynh</h2><p>Nếu quên mật khẩu, mã này là cách khôi phục tài khoản. Mã chỉ được hiển thị một lần.</p><code>{recoveryCode}</code><button className="btn btn-soft btn-wide" onClick={()=>void navigator.clipboard?.writeText(recoveryCode)}>Sao chép mã khôi phục</button><button className="btn btn-primary btn-wide" onClick={()=>setRecoveryCode('')}>Tôi đã lưu mã ở nơi an toàn</button></div></div>}
  <header className="site-header">
   <div className="container header-inner">
    <button className="brand-logo" onClick={()=>{setError('');setScreen('home')}}><span className="brand-mark">M</span><span className="brand-name">MONSTER <em>MATH</em></span></button>
    <nav className="header-actions"><span className="hello-name">Xin chào, {user.email.split('@')[0]}! 👋</span><button className="btn btn-ghost" onClick={()=>setScreen('security')}>Tài khoản</button><button className="btn btn-outline" onClick={()=>void logout()}>Đăng xuất</button></nav>
   </div>
  </header>
  {error&&<div className="container"><div className="alert" role="alert">{error}<button onClick={()=>setError('')}>×</button></div></div>}
  {screen==='home'&&<main>
    <div className="hero-section"><div className="container hero-content">
     <div className="hero-copy"><span className="eyebrow">✦ HỌC QUA VẬN ĐỘNG · DÀNH CHO LỚP 1–5</span>
      <h1>Biến bài học thành <span>cuộc phiêu lưu!</span></h1>
      <p>Giơ tay chọn đáp án. Đấm quái vật. Mở kho báu. Mỗi câu trả lời đúng là một sức mạnh mới!</p>
      <div className="hero-tags"><span>🖐 Camera AI</span><span>📺 Chiếu lên TV</span><span>🧠 4 môn học</span></div>
     </div>
     <div className="hero-art"><div className="hero-blob"><span className="hero-monster">👾</span><span className="hero-star s1">✦</span><span className="hero-star s2">✧</span><span className="hero-chest">🎁</span></div><span className="hero-card"><strong>+20 XP</strong><small>Trả lời chính xác!</small></span></div>
    </div></div>
    <section className="container dashboard-section">
     <div className="section-heading"><div><span className="eyebrow dark">BẮT ĐẦU NÀO</span><h2>Chọn nhà thám hiểm</h2><p>Mỗi bé có lớp học, cấp độ và tiến độ riêng.</p></div><button className="btn btn-primary" onClick={()=>{setEditProfile(null);setScreen('profile')}}>＋ Thêm bé</button></div>
     {profiles.length===0?<div className="empty-state"><div className="empty-icon">🌟</div><h3>Chưa có nhà thám hiểm nào</h3><p>Thêm hồ sơ cho con để lưu hành trình học tập riêng nhé!</p><button className="btn btn-primary" onClick={()=>{setEditProfile(null);setScreen('profile')}}>Tạo hồ sơ đầu tiên</button></div>:
      <div className="profile-grid">{profiles.map((p,i)=><article className="profile-card" key={p.id}>
       <div className="profile-portrait" style={{background:['#ebe3ff','#e3f9f0','#ffe5d8','#e1efff'][i%4]}}>{['🦊','🐼','🐲','🦄'][i%4]}</div>
       <div className="profile-body"><span className="tiny-label">NHÀ THÁM HIỂM #{i+1}</span><h3>{p.name}</h3>
        <div className="profile-meta"><span>📘 Lớp {p.grade}</span><span>⚔ {LEVELS.find((l:{id:string})=>l.id===p.difficulty)?.name}</span></div>
        <div className="subject-line">{SUBJECTS.find((s:{id:number})=>s.id===p.subject)?.name}</div>
        <button className="btn btn-primary play-btn" onClick={()=>openGame(p)}><Icon name="play"/> BẮT ĐẦU PHIÊU LƯU</button>
        <div className="profile-links"><button onClick={()=>void viewProgress(p)}>📊 Tiến độ</button><button onClick={()=>{setEditProfile(p);setScreen('profile')}}>⚙ Cài đặt</button></div>
       </div>
      </article>)}</div>}
    </section>
    <section className="container how-section">
     <div className="section-heading"><div><span className="eyebrow dark">3 BƯỚC THẬT ĐƠN GIẢN</span><h2>Chơi bằng chính chuyển động của bé</h2></div></div>
     <div className="steps-grid"><div className="step-card"><div className="step-emoji">📱</div><span>BƯỚC 01</span><h3>Mở game trên điện thoại</h3><p>Bật camera và đặt iPhone trước mặt bé. Không cần thiết bị chuyên dụng.</p></div><div className="step-card"><div className="step-emoji">📺</div><span>BƯỚC 02</span><h3>Chiếu lên màn hình TV</h3><p>Dùng tính năng phản chiếu màn hình nếu TV hỗ trợ AirPlay hoặc bộ nhận tương thích.</p></div><div className="step-card"><div className="step-emoji">🥊</div><span>BƯỚC 03</span><h3>Học, vận động, chiến thắng</h3><p>Giơ tay chọn đáp án, tung đòn và mở kho báu khi vượt ải.</p></div></div>
    </section>
   </main>}
  {screen==='profile'&&<ProfileEditor initial={editProfile} onCancel={()=>setScreen('home')} onSave={async(fields)=>{
   setBusy(true);setError('');
   try{if(editProfile)await account.updateProfile(editProfile.id,fields);else await account.addProfile(fields);await refreshProfiles();setScreen('home')}
   catch(err){setError(niceError(err))}finally{setBusy(false)}
  }} onDelete={editProfile?async()=>{
   if(!window.confirm('Xóa hồ sơ và toàn bộ lịch sử học của bé này?'))return;
   setBusy(true);try{await account.removeProfile(editProfile.id);await refreshProfiles();setScreen('home')}catch(err){setError(niceError(err))}finally{setBusy(false)}
  }:undefined} busy={busy}/>}
  {screen==='progress'&&active&&<main className="container inner-page"><button className="back-link" onClick={()=>setScreen('home')}>← Quay lại</button><div className="section-heading"><div><span className="eyebrow dark">HÀNH TRÌNH HỌC TẬP</span><h2>Thành tích của {active.name}</h2><p>Lớp {active.grade} · {SUBJECTS.find((x:{id:number})=>x.id===active.subject)?.name}</p></div></div>
   {progress?<><div className="stat-grid"><Stat icon="⚔" value={progress.summary.sessions||0} name="Trận đã chơi"/><Stat icon="🎯" value={progress.summary.asked?Math.round(progress.summary.correct/progress.summary.asked*100)+'%':'—'} name="Đúng lần đầu"/><Stat icon="💎" value={progress.summary.coins||0} name="Xu tích lũy"/><Stat icon="✅" value={(progress.summary.correct||0)+'/'+(progress.summary.asked||0)} name="Bài đúng / tổng"/></div>
    <div className="panel"><h3>Lịch sử phiêu lưu</h3>{progress.history.length===0?<p>Chưa có trận đấu nào. Hãy bắt đầu trò chơi đầu tiên!</p>:<div className="history-list">{progress.history.map(h=><div className="history-item" key={h.play_id}><div><strong>⚔ Monster Math · Lớp {h.grade}</strong><small>{new Date(h.created_at).toLocaleString('vi-VN')}</small></div><span>{h.correct}/{h.asked} đúng · {h.coins} xu</span></div>)}</div>}</div></>:<div className="panel">Đang tải dữ liệu…</div>}
  </main>}
  {screen==='summary'&&active&&result&&<main className="container summary-page">
   <div className="summary-panel"><div className="summary-trophy">🏆</div><span className="eyebrow dark">NHIỆM VỤ HOÀN THÀNH</span><h1>Tuyệt vời, {active.name}!</h1><p>Quái vật đã bị đánh bại và kho báu đã thuộc về con!</p><div className="summary-stars">{Array.from({length:3},(_,i)=><span key={i} className={i<result.stars?'':'dim'}>★</span>)}</div>
   <div className="summary-stats"><div><strong>{result.correct}/{result.asked}</strong><small>Đúng lần đầu</small></div><div><strong>{result.coins} 💎</strong><small>Xu nhận được</small></div><div><strong>{Math.max(1,Math.ceil(result.durationMs/60000))} phút</strong><small>Thời gian chơi</small></div></div>
   <div className="summary-actions"><button className="btn btn-primary" onClick={()=>openGame(active,demo)}>⚔ Chơi trận mới</button><button className="btn btn-soft" onClick={()=>setScreen('home')}>Về trang chủ</button></div>
   </div>
  </main>}
  {screen==='security'&&<SecurityPanel user={user} onBack={()=>setScreen('home')}/>}
  <footer className="site-footer">MONSTER MATH · Một thế giới học tập vui vẻ và an toàn · Camera không ghi hình lên máy chủ.</footer>
 </div>
}
function Stat({icon,value,name}:{icon:string;value:string|number;name:string}){return <div className="stat-card"><span>{icon}</span><strong>{value}</strong><small>{name}</small></div>}
function ProfileEditor({initial,onCancel,onSave,onDelete,busy}:{initial:Profile|null;onCancel:()=>void;onSave:(p:Omit<Profile,'id'|'created_at'>)=>void;onDelete?:()=>void;busy:boolean}){
 const [name,setName]=useState(initial?.name||'');
 const [grade,setGrade]=useState(initial?.grade||3);
 const [difficulty,setDifficulty]=useState<Difficulty>(initial?.difficulty||'medium');
 const [subject,setSubject]=useState(initial?.subject??0);
 return <main className="container inner-page"><button className="back-link" onClick={onCancel}>← Quay lại</button><div className="editor-layout"><div className="editor-intro"><span className="eyebrow dark">THIẾT LẬP HÀNH TRÌNH</span><h1>{initial?'Chỉnh sửa hồ sơ':'Tạo nhà thám hiểm mới'}</h1><p>Mỗi cấp lớp sẽ có các thử thách riêng. Có thể thay đổi cấp độ bất cứ lúc nào.</p><div className="intro-art">🧙‍♂️<span>✦</span></div></div>
  <form className="panel editor-form" onSubmit={e=>{e.preventDefault();onSave({name:name.trim(),grade,difficulty,subject})}}>
   <label className="field"><span>Tên gọi của bé</span><input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="Ví dụ: Phong, Mimi…"/></label>
   <div className="field"><span>Bé đang học lớp mấy?</span><div className="choose-grid grade-choices">{GRADES.map((g:number)=><button type="button" key={g} onClick={()=>setGrade(g)} className={'choose '+(grade===g?'selected':'')}>Lớp {g}</button>)}</div></div>
   <div className="field"><span>Độ khó</span><div className="choose-grid level-choices">{LEVELS.map((l:{id:string;name:string;icon:string})=><button type="button" key={l.id} onClick={()=>setDifficulty(l.id as Difficulty)} className={'choose '+(difficulty===l.id?'selected':'')}><b>{l.icon}</b>{l.name}</button>)}</div></div>
   <div className="field"><span>Chọn môn học</span><div className="choose-grid subject-choices">{SUBJECTS.map((s:{id:number;name:string;icon:string})=><button type="button" key={s.id} onClick={()=>setSubject(s.id)} className={'choose '+(subject===s.id?'selected':'')}><b>{s.icon}</b>{s.name}</button>)}</div></div>
   <button className="btn btn-primary btn-wide" disabled={busy||!name.trim()} type="submit">{busy?'Đang lưu…':'✦ '+(initial?'Lưu thay đổi':'Tạo nhà thám hiểm')}</button>
   {onDelete&&<button className="btn btn-danger btn-wide" disabled={busy} type="button" onClick={onDelete}>Xóa hồ sơ học sinh</button>}
  </form></div></main>
}
function AuthScreen({mode,setMode,onSuccess,onDemo}:{mode:AuthMode;setMode:(m:AuthMode)=>void;onSuccess:(u:ParentUser,recoveryCode?:string)=>Promise<void>;onDemo:()=>void}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[recovery,setRecovery]=useState(''),[newPassword,setNewPassword]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[newRecoveryCode,setNewRecoveryCode]=useState('');
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError('');
  try{
   if(mode==='register'){
     if(password!==confirm)throw Error('Mật khẩu nhập lại chưa khớp');
     const result=await account.register(email,password);await onSuccess(result.user,result.recoveryCode);
   }else if(mode==='login'){const result=await account.login(email,password);await onSuccess(result.user)}
   else{const result=await account.recover(email,recovery,newPassword);setNewRecoveryCode(result.recoveryCode);setMode('login');setError('Đổi mật khẩu thành công. Hãy đăng nhập và lưu mã khôi phục mới.')}
  }catch(err){setError(niceError(err))}finally{setBusy(false)}
 };
 return <div className="auth-page"><div className="auth-story"><a className="brand-logo inverse" href="/"><span className="brand-mark">M</span><span className="brand-name">MONSTER <em>MATH</em></span></a>
   <div className="auth-story-content"><span className="eyebrow">✦ HỌC VUI NHƯ CHƠI</span><h1>Học thông minh.<br/><em>Chơi hết mình!</em></h1><p>Con dùng đôi tay để điều khiển anh hùng, giải câu hỏi để đánh bại quái vật và mở kho báu.</p><div className="auth-monster"><div>👾</div><span>✨</span><span>⭐</span></div><div className="auth-feature">✓ Camera xử lý ngay trên thiết bị<br/>✓ Chương trình lớp 1–5 · 4 môn học<br/>✓ Lưu tiến độ riêng cho từng bé</div></div>
   <div className="auth-foot">Dành cho phụ huynh đồng hành cùng con.</div>
  </div><div className="auth-right"><div className="auth-panel">
    <div className="auth-mobile-brand">✦ MONSTER MATH</div>
    <span className="eyebrow dark">CHÀO MỪNG ĐẾN THẾ GIỚI CỦA CHÚNG MÌNH</span>
    <h2>{mode==='login'?'Đăng nhập':mode==='register'?'Tạo tài khoản phụ huynh':'Khôi phục tài khoản'}</h2>
    <p>{mode==='login'?'Cùng con tiếp tục hành trình vượt ải nào!':mode==='register'?'Bắt đầu tạo những kỷ niệm học tập thật vui.':'Nhập mã khôi phục đã được cung cấp lúc đăng ký.'}</p>
    {newRecoveryCode&&<div className="recovery-box"><strong>🔐 Mã khôi phục mới của bạn</strong><code>{newRecoveryCode}</code><span>Hãy lưu mã này ở nơi an toàn. Mã chỉ hiển thị trong lần này.</span><button className="btn btn-soft" type="button" onClick={()=>void navigator.clipboard?.writeText(newRecoveryCode)}>Sao chép mã</button><button className="btn btn-outline" onClick={()=>setNewRecoveryCode('')}>Tôi đã lưu mã</button></div>}
    {error&&<div className="alert" role="alert">{error}</div>}
    <form onSubmit={e=>void submit(e)} className="auth-form">
      <label className="field"><span>Email phụ huynh</span><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="email@example.com"/></label>
      {mode!=='recover'&&<label className="field"><span>Mật khẩu</span><input type="password" minLength={mode==='register'?10:undefined} required autoComplete={mode==='register'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Nhập mật khẩu"/></label>}
      {mode==='register'&&<><label className="field"><span>Nhập lại mật khẩu</span><input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label><small className="password-rule">Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.</small></>}
      {mode==='recover'&&<><label className="field"><span>Mã khôi phục 32 ký tự</span><input required maxLength={32} value={recovery} onChange={e=>setRecovery(e.target.value.toUpperCase())} placeholder="Mã khôi phục"/></label><label className="field"><span>Mật khẩu mới</span><input required type="password" minLength={10} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label></>}
      <button className="btn btn-primary btn-wide" disabled={busy||Boolean(newRecoveryCode)} type="submit">{busy?'Đang xử lý…':mode==='login'?'Đăng nhập →':mode==='register'?'Tạo tài khoản →':'Đặt lại mật khẩu →'}</button>
    </form>
    <div className="auth-switch">{mode==='login'?<><button onClick={()=>{setMode('recover');setError('')}}>Quên mật khẩu?</button><span>Chưa có tài khoản? <button onClick={()=>{setMode('register');setError('')}}>Đăng ký</button></span></>:<button onClick={()=>{setMode('login');setError('')}}>← Quay về đăng nhập</button>}</div>
    <div className="auth-demo"><span>Hoặc trải nghiệm ngay</span><button className="btn btn-outline btn-wide" onClick={onDemo}>🎮 Chơi thử không cần tài khoản</button><small>Chơi thử sẽ không lưu lịch sử.</small></div>
   </div></div></div>;
}
function SecurityPanel({user,onBack}:{user:ParentUser;onBack:()=>void}){
 const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setMessage('');
  try{await account.changePassword(current,next);setMessage('Mật khẩu đã được thay đổi.');setCurrent('');setNext('')}
  catch(err){setMessage(niceError(err))}finally{setBusy(false)}
 };
 return <main className="container inner-page"><button className="back-link" onClick={onBack}>← Quay lại</button><div className="editor-layout"><div className="editor-intro"><span className="eyebrow dark">BẢO MẬT</span><h1>Tài khoản phụ huynh</h1><p>{user.email}</p><p>Tài khoản được bảo vệ bằng phiên đăng nhập HttpOnly và mật khẩu băm PBKDF2.</p></div><form className="panel editor-form" onSubmit={e=>void save(e)}><h2>Đổi mật khẩu</h2>{message&&<div className="alert">{message}</div>}<label className="field"><span>Mật khẩu hiện tại</span><input type="password" autoComplete="current-password" required value={current} onChange={e=>setCurrent(e.target.value)}/></label><label className="field"><span>Mật khẩu mới</span><input type="password" minLength={10} autoComplete="new-password" required value={next} onChange={e=>setNext(e.target.value)}/></label><small className="password-rule">Tối thiểu 10 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.</small><button className="btn btn-primary btn-wide" type="submit" disabled={busy}>{busy?'Đang cập nhật…':'Đổi mật khẩu'}</button></form></div></main>;
}
