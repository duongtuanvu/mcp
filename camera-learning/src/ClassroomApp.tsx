import {QuestionVisual} from './components/QuestionVisual';
import { useEffect, useState, type FormEvent } from 'react';
import { account, api, ApiError } from './api';
import type { Profile } from './types';
import { SUBJECTS, LEVELS } from './game/rules.mjs';
import './classrooms.css';

type Class={id:string;title:string;grade:number};
type Joined=Class & {member_id:string;profile_id:string;alias:string};
type Assignment={id:string;title:string;subject:number;level:string;total:number;due_at:number;correct?:number|null;submitted_at?:number|null};
type Member={id:string;alias:string};
type Detail={classroom:Class;members:Member[];assignments:Assignment[]};
type Report={title:string;total:number;dueAt:number;rows:{member_id:string;alias:string;correct:number|null;total:number|null;submitted_at:number|null}[]};
type Submission={correct:number;total:number;submitted_at:number};
type Work={title?:string;dueAt?:number;questions?:{text:string;context?:string;visual?:unknown;options:string[]}[];submission?:Submission};
const path=(id:string)=>'classrooms/'+id;
const message=(e:unknown)=>e instanceof Error?e.message:'Có lỗi xảy ra.';
const date=(n:number)=>new Date(n).toLocaleString('vi-VN');
const subjectName=(id:number)=>SUBJECTS.find((s:{id:number})=>s.id===id)?.name||'Môn học';
function ClassroomApp(){
 const [profiles,setProfiles]=useState<Profile[]>([]),[owned,setOwned]=useState<Class[]>([]),[joined,setJoined]=useState<Joined[]>([]);
 const [status,setStatus]=useState<'loading'|'ready'|'login'|'error'>('loading'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [selection,setSelection]=useState<{kind:'teacher';id:string}|{kind:'student';member:Joined}|null>(null);
 const [code,setCode]=useState(''),[notice,setNotice]=useState('');
 const reload=async()=>{
  const [classes,p]=await Promise.all([api<{owned:Class[];joined:Joined[]}>('classrooms'),account.profiles()]);
  setOwned(classes.owned);setJoined(classes.joined);setProfiles(p.profiles);setStatus('ready');
 };
 useEffect(()=>{let active=true;void account.me().then(()=>Promise.all([api<{owned:Class[];joined:Joined[]}>('classrooms'),account.profiles()])).then(([c,p])=>{if(active){setOwned(c.owned);setJoined(c.joined);setProfiles(p.profiles);setStatus('ready');}}).catch(e=>{if(active){setError(message(e));setStatus(e instanceof ApiError&&e.status===401?'login':'error');}});return()=>{active=false;};},[]);
 async function run(job:()=>Promise<void>){if(busy)return;setBusy(true);setError('');setNotice('');try{await job();}catch(e){setError(message(e));}finally{setBusy(false);}}
 const create=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form);
  void run(async()=>{const r=await api<{id:string;inviteCode:string}>('classrooms','POST',{title:d.get('title'),grade:Number(d.get('grade')),consent:d.get('consent')==='on'});setCode(r.inviteCode);form.reset();await reload();setNotice('Đã tạo lớp. Hãy lưu mã mời riêng.');});
 };
 const join=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form);
  void run(async()=>{await api('classrooms/join','POST',{code:d.get('code'),alias:d.get('alias'),profileId:d.get('profile'),consent:d.get('consent')==='on'});form.reset();await reload();setNotice('Đã tham gia lớp.');});
 };
 if(status==='loading')return <p role="status">Đang tải lớp học…</p>;
 if(status==='login')return <div className="portal-card"><h2>Đăng nhập tài khoản người lớn</h2><p>Dùng tài khoản Monster Math hiện có hoặc đăng ký trong khu học và chơi, sau đó quay lại đây.</p><a className="cta" href="/choi/">Đăng nhập / đăng ký</a></div>;
 if(status==='error')return <div className="portal-card"><p role="alert">{error}</p><button className="cta" onClick={()=>location.reload()}>Thử lại</button></div>;
 if(selection)return <div className="classroom-stack"><button className="cta secondary" onClick={()=>{setSelection(null);setCode('');void run(reload);}}>← Danh sách lớp</button>{selection.kind==='teacher'?<Teacher key={selection.id} id={selection.id}/>:<Student key={selection.member.member_id} member={selection.member} onLeave={()=>{setSelection(null);void run(reload);}}/>}</div>;
 return <div className="classroom-stack">

  <p role="status">{notice}</p>{error&&<p role="alert" className="classroom-error">{error}</p>}
  <section className="portal-card classroom-stack"><h2>Lớp tôi quản lý ({owned.length})</h2>{!owned.length&&<p>Chưa tạo lớp nào.</p>}{owned.map(c=><button type="button" key={c.id} className="classroom-row" onClick={()=>{setCode('');setSelection({kind:'teacher',id:c.id});}}><strong>{c.title}</strong><span>Lớp {c.grade} · Quản lý →</span></button>)}</section>
  <section className="portal-card classroom-stack"><h2>Lớp của con ({joined.length})</h2>{!joined.length&&<p>Chưa tham gia lớp nào.</p>}{joined.map(c=><button type="button" key={c.member_id} className="classroom-row" onClick={()=>setSelection({kind:'student',member:c})}><strong>{c.title} · {c.alias}</strong><span>Lớp {c.grade} · Bài được giao →</span></button>)}</section>
  <div className="classroom-grid">
   <details className="portal-card classroom-disclosure"><summary>Tạo lớp học</summary><form className="classroom-stack" onSubmit={create}><label>Tên lớp<input name="title" maxLength={80} required placeholder="Ví dụ: Toán lớp 3A"/></label><label>Khối lớp<select name="grade" defaultValue="3">{[1,2,3,4,5].map(g=><option key={g} value={g}>Lớp {g}</option>)}</select></label><label className="classroom-check"><input name="consent" type="checkbox" required/> Tôi là người lớn và có trách nhiệm bảo vệ thông tin học sinh.</label><button className="cta" disabled={busy}>Tạo lớp và mã mời</button>{code&&<Invite code={code}/>}</form></details>
   <details className="portal-card classroom-disclosure"><summary>Tham gia lớp</summary><form className="classroom-stack" onSubmit={join}><label>Mã mời riêng<input name="code" autoComplete="off" required maxLength={32} minLength={32}/></label><label>Hồ sơ bé<select name="profile" required defaultValue=""><option value="" disabled>Chọn hồ sơ</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name} · Lớp {p.grade}</option>)}</select></label>{!profiles.length&&<a href="/choi/">Tạo hồ sơ bé trước</a>}<label>Bí danh trong lớp<input name="alias" required maxLength={32} placeholder="Ví dụ: Sao xanh"/></label><label className="classroom-check"><input name="consent" type="checkbox" required/> Tôi có quyền quản lý hồ sơ này và đồng ý chia sẻ bí danh, điểm và thời điểm nộp với chủ lớp.</label><button className="cta" disabled={busy||!profiles.length}>Tham gia</button></form></details>
  </div>
 </div>;
}
function Invite({code}:{code:string}){
 const [copied,setCopied]=useState(false);
 return <div className="classroom-invite"><p>Mã mời chỉ hiển thị khi tạo hoặc đổi. Chia sẻ riêng với phụ huynh.</p><code>{code}</code><button type="button" className="cta secondary" onClick={()=>void navigator.clipboard.writeText(code).then(()=>setCopied(true)).catch(()=>setCopied(false))}>{copied?'Đã sao chép':'Sao chép mã'}</button></div>;
}
function Teacher({id}:{id:string}){
 const [detail,setDetail]=useState<Detail|null>(null),[report,setReport]=useState<Report|null>(null),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[deleted,setDeleted]=useState(false);
 const [tab,setTab]=useState<'assignments'|'members'|'results'>('assignments');
 const load=async()=>{setDetail(await api<Detail>(path(id)));setReport(null);};
 useEffect(()=>{let active=true;void api<Detail>(path(id)).then(d=>{if(active)setDetail(d);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[id]);
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}}
 const create=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f);void run(async()=>{await api(path(id)+'/assignments','POST',{title:d.get('title'),subject:Number(d.get('subject')),level:d.get('level'),count:Number(d.get('count')),dueAt:new Date(String(d.get('due'))).getTime()});f.reset();await load();});};
 if(deleted)return <p role="status">Đã xóa lớp và dữ liệu liên quan.</p>;
 if(!detail)return <p role="status">{error||'Đang tải lớp…'}</p>;
 const done=report?.rows.filter(r=>r.correct!==null)||[];
 return <div className="classroom-stack">
  <section className="portal-card classroom-stack"><h2>{detail.classroom.title} · Lớp {detail.classroom.grade}</h2><p>{detail.members.length}/60 học sinh · {detail.assignments.length}/30 bài giao</p><details className="classroom-disclosure classroom-management"><summary>Mã mời và cài đặt lớp</summary><div className="actions"><button className="cta" disabled={busy} onClick={()=>void run(async()=>{const r=await api<{inviteCode:string}>(path(id)+'/invite','POST',{});setCode(r.inviteCode);})}>Tạo mã mời mới</button><button className="cta secondary" disabled={busy} onClick={()=>void run(async()=>{await api(path(id)+'/invite','POST',{disable:true});setCode('');})}>Thu hồi mã mời</button><button className="cta secondary" disabled={busy} onClick={()=>{if(confirm('Xóa lớp, thành viên và tất cả kết quả bài giao?'))void run(async()=>{await api(path(id),'DELETE',{});setDeleted(true);setCode('');});}}>Xóa lớp</button></div>{code&&<Invite code={code}/>}</details></section>
  <nav className="classroom-tabs" aria-label="Nội dung lớp học">{([{id:'assignments',label:'Bài giao'},{id:'members',label:'Học sinh'},{id:'results',label:'Kết quả'}] as const).map(item=><button type="button" key={item.id} aria-pressed={tab===item.id} aria-controls={'classroom-'+item.id} onClick={()=>setTab(item.id)}>{item.label}</button>)}</nav>
  <div id="classroom-assignments" hidden={tab!=='assignments'} className="classroom-stack">
  <details className="portal-card classroom-disclosure"><summary>Giao bài luyện tập mới</summary><form className="classroom-stack" onSubmit={create}><label>Tên bài<input name="title" required maxLength={80}/></label><div className="classroom-grid"><label>Môn<select name="subject">{SUBJECTS.map((s:{id:number;name:string})=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Mức độ<select name="level">{LEVELS.map((l:{id:string;name:string})=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Số câu<select name="count" defaultValue="10">{[5,10,15,20,30].map(n=><option key={n}>{n}</option>)}</select></label><label>Hạn nộp (giờ địa phương)<input type="datetime-local" name="due" required/></label></div><p>Cả lớp nhận cùng một bộ câu hỏi; một lần nộp mỗi thành viên. Đây là luyện tập, không phải kỳ thi chống gian lận.</p><button className="cta" disabled={busy}>Giao bài</button></form></details>
  <section className="portal-card classroom-stack"><h2>Bài đã giao</h2>{detail.assignments.map(a=><article className="classroom-item" key={a.id}><strong>{a.title}</strong><p>{subjectName(a.subject)} · {a.total} câu · Hạn {date(a.due_at)}</p><div className="actions"><button className="cta secondary" disabled={busy} onClick={()=>void run(async()=>{setReport(await api<Report>(path(id)+'/assignments/'+a.id+'/report'));setTab('results');})}>Xem kết quả</button><button className="cta secondary" disabled={busy} onClick={()=>{if(confirm('Xóa bài và các kết quả?'))void run(async()=>{await api(path(id)+'/assignments/'+a.id,'DELETE',{});await load();});}}>Xóa bài</button></div></article>)}{!detail.assignments.length&&<p>Chưa giao bài.</p>}</section>
  </div>
  <div id="classroom-results" hidden={tab!=='results'} className="classroom-stack">
  <section className="portal-card classroom-stack"><h2>Kết quả bài luyện tập</h2><p>Chọn bài để xem tiến độ nộp và điểm của từng học sinh.</p><div className="classroom-report-picker">{detail.assignments.map(a=><button type="button" className="classroom-row" key={a.id} disabled={busy} onClick={()=>void run(async()=>setReport(await api<Report>(path(id)+'/assignments/'+a.id+'/report')))}>{a.title}<span>Xem →</span></button>)}</div>{!detail.assignments.length&&<p>Chưa có bài giao để xem kết quả.</p>}</section>
  {report&&<section className="portal-card classroom-stack"><h2>Báo cáo: {report.title}</h2><p>Đã nộp {done.length}/{report.rows.length} · Trung bình {done.length?Math.round(done.reduce((n,r)=>n+100*(r.correct??0)/(r.total||1),0)/done.length)+'%':'—'}</p><p>Danh sách riêng của chủ lớp, sắp theo điểm; không chia sẻ với học sinh.</p><div className="classroom-table"><table><thead><tr><th>Bí danh</th><th>Điểm</th><th>Nộp lúc</th></tr></thead><tbody>{report.rows.map(r=><tr key={r.member_id}><td>{r.alias}</td><td>{r.correct===null?'Chưa nộp':r.correct+'/'+r.total}</td><td>{r.submitted_at?date(r.submitted_at):'—'}</td></tr>)}</tbody></table></div></section>}
  </div>
  <section id="classroom-members" hidden={tab!=='members'} className="portal-card classroom-stack"><h2>Học sinh ({detail.members.length})</h2>{detail.members.map(m=><div key={m.id} className="classroom-row"><strong>{m.alias}</strong><button className="cta secondary" disabled={busy} onClick={()=>{if(confirm('Xóa thành viên và kết quả của thành viên khỏi lớp?'))void run(async()=>{await api(path(id)+'/members/'+m.id,'DELETE',{});await load();});}}>Xóa</button></div>)}{!detail.members.length&&<p>Chưa có thành viên. Gửi mã mời riêng cho phụ huynh.</p>}</section>
  {error&&<p role="alert" className="classroom-error">{error}</p>}
 </div>;
}
function Student({member,onLeave}:{member:Joined;onLeave:()=>void}){
 const [assignments,setAssignments]=useState<Assignment[]>([]),[loaded,setLoaded]=useState(false),[work,setWork]=useState<Work|null>(null),[active,setActive]=useState(''),[answers,setAnswers]=useState<(number|null)[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const url=path(member.id)+'/work',query='?profileId='+encodeURIComponent(member.profile_id);
 async function load(){const r=await api<{assignments:Assignment[]}>(url+query);setAssignments(r.assignments);setLoaded(true);}
 useEffect(()=>{let alive=true;void api<{assignments:Assignment[]}>(url+query).then(r=>{if(alive){setAssignments(r.assignments);setLoaded(true);}}).catch(e=>{if(alive)setError(message(e));});return()=>{alive=false;};},[url,query]);
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}}
 return <div className="classroom-stack"><section className="portal-card classroom-stack"><h2>{member.title} · {member.alias}</h2><button className="cta secondary" disabled={busy} onClick={()=>{if(confirm('Rời lớp và xóa các điểm đã chia sẻ?'))void run(async()=>{await api(path(member.id)+'/leave','POST',{profileId:member.profile_id});onLeave();});}}>Rời lớp</button></section>
  {!work&&<section className="portal-card classroom-stack"><h2>Bài được giao</h2>{!loaded&&!error&&<p>Đang tải…</p>}{loaded&&!assignments.length&&<p>Chưa có bài.</p>}{assignments.map(a=><article key={a.id} className="classroom-item"><strong>{a.title}</strong><p>{subjectName(a.subject)} · {a.total} câu · Hạn {date(a.due_at)}</p><button className="cta" disabled={busy||(a.submitted_at==null&&Date.now()>=a.due_at)} onClick={()=>void run(async()=>{const w=await api<Work>(url+'/'+a.id+query);setActive(a.id);setWork(w);setAnswers(Array(w.questions?.length||0).fill(null));})}>{a.submitted_at!=null?'Xem điểm '+a.correct+'/'+a.total:Date.now()>=a.due_at?'Đã hết hạn':'Làm bài'}</button></article>)}</section>}
  {work&&<section className="portal-card classroom-stack"><h2>{work.title||'Kết quả bài giao'}</h2>{work.submission?<p role="status"><strong>{work.submission.correct}/{work.submission.total} câu đúng</strong> · Đã nộp {date(work.submission.submitted_at)}</p>:<>{work.questions?.map((q,i)=><fieldset className="classroom-question" key={i}><legend>Câu {i+1}. {q.text}</legend>{q.context&&<p>{q.context}</p>}<QuestionVisual visual={q.visual}/>{q.options.map((o,j)=><label className="classroom-check" key={j}><input type="radio" name={'q'+i} disabled={busy} checked={answers[i]===j} onChange={()=>setAnswers(a=>a.map((v,k)=>k===i?j:v))}/>{String.fromCharCode(65+j)}. {o}</label>)}</fieldset>)}<p role="status">{answers.filter(a=>a!==null).length}/{answers.length} câu đã trả lời</p><button className="cta" disabled={busy||answers.some(a=>a===null)} onClick={()=>{if(confirm('Nộp bài? Mỗi thành viên chỉ nộp một lần.'))void run(async()=>{const r=await api<Work>(url+'/'+active,'POST',{profileId:member.profile_id,answers});setWork(r);setAnswers([]);await load();});}}>Nộp bài</button></>}<button className="cta secondary" disabled={busy} onClick={()=>{if(work.submission||confirm('Thoát và bỏ câu trả lời chưa nộp?')){setWork(null);setAnswers([]);}}}>Về danh sách bài</button></section>}
  {error&&<p role="alert" className="classroom-error">{error}</p>}
 </div>;
}
export default ClassroomApp;
