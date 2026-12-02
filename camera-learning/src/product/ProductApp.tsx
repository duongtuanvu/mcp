import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { ProductStatus } from './LearningPlanPanel';
import './product.css';

type Target={user:{id:string;email:string};plan:'free'|'premium';expiresAt:number|null;audit:{action:'grant'|'revoke';expires_at:number|null;created_at:number}[]};
const date=(n:number)=>new Date(n).toLocaleString('vi-VN');
const msg=(e:unknown)=>e instanceof Error?e.message:'Có lỗi xảy ra.';
function AdminPanel(){
 const [email,setEmail]=useState(''),[target,setTarget]=useState<Target|null>(null),[days,setDays]=useState('30'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function lookup(value:string){return api<Target>('product/admin/lookup','POST',{email:value});}
 async function search(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setTarget(null);setError('');setNotice('');try{setTarget(await lookup(email));}catch(e){setError(msg(e));}finally{setBusy(false);}}
 async function mutate(action:'grant'|'revoke'){
  if(!target||busy)return;
  const n=Number(days);
  if(action==='grant'&&(!Number.isInteger(n)||n<1||n>365)){setError('Chọn từ 1 đến 365 ngày.');return;}
  if(!window.confirm(action==='grant'?'Đặt lại hạn Premium của '+target.user.email+' thành '+n+' ngày kể từ bây giờ?':'Thu hồi Premium của '+target.user.email+'?'))return;
  setBusy(true);setError('');setNotice('');
  try{await api('product/admin/entitlement','POST',{userId:target.user.id,action,days:n,confirm:true});setNotice('Đã cập nhật quyền trên máy chủ.');setTarget(null);setTarget(await lookup(target.user.email));}catch(e){setError(msg(e));}finally{setBusy(false);}
 }
 return <section className="portal-card product-stack"><h2>Quản trị gói học</h2><p>Chỉ dành cho quản trị viên được cấu hình trên máy chủ. Tìm theo email chính xác; không có danh sách học sinh hoặc truy cập bài làm.</p>
 <form className="product-stack" onSubmit={search}><label>Email tài khoản<input type="email" maxLength={254} required value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setTarget(null);setNotice('');}}/></label><button type="submit" className="product-button" disabled={busy}>Tìm tài khoản</button></form>
 {target&&<div className="product-stack"><h3>{target.user.email}</h3><p>Gói hiện tại: <strong>{target.plan==='premium'?'Premium':'Free'}</strong>{target.expiresAt?' · Hạn '+date(target.expiresAt):''}</p><label>Số ngày kể từ lúc cấp<input type="number" min={1} max={365} step={1} value={days} disabled={busy} onChange={e=>setDays(e.target.value)}/></label><div className="product-actions"><button type="button" className="product-button" disabled={busy} onClick={()=>void mutate('grant')}>Cấp / đặt lại Premium</button><button type="button" className="product-button" disabled={busy} onClick={()=>void mutate('revoke')}>Thu hồi Premium</button></div><h3>10 thay đổi gần nhất</h3><ul className="product-history">{target.audit.map((r,i)=><li key={i}>{r.action==='grant'?'Cấp quyền':'Thu hồi'} · {date(r.created_at)}{r.expires_at?' · Hạn '+date(r.expires_at):''}</li>)}</ul>{!target.audit.length&&<p>Chưa có lịch sử.</p>}</div>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="product-error">{error}</p>}
 </section>;
}
export function ProductApp(){
 const [status,setStatus]=useState<ProductStatus|null>(null),[error,setError]=useState(''),[login,setLogin]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{let alive=true;void api<ProductStatus>('product/status').then(r=>{if(alive)setStatus(r);}).catch(e=>{if(alive){if(e instanceof ApiError&&e.status===401)setLogin(true);else setError(msg(e));}}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);
 return <div className="product-stack"><section className="portal-card product-stack"><h2>Gói tài khoản của bạn</h2>{loading&&<p role="status">Đang kiểm tra…</p>}{login&&<><p>Đăng nhập tài khoản phụ huynh rồi quay lại để kiểm tra gói.</p><a className="cta" href="/choi/">Đăng nhập</a></>}{status&&<><p><strong>{status.plan==='premium'?'Premium đang hoạt động':'Free'}</strong>{status.expiresAt&&status.plan==='premium'?' · Hạn '+date(status.expiresAt):''}</p><p>Vào báo cáo của bé để xem lộ trình học.</p><a className="cta" href="/choi/">Vào học và chơi</a></>}{error&&<><p role="alert">{error}</p><button className="product-button" onClick={()=>location.reload()}>Thử lại</button></>}</section>{status?.admin&&<AdminPanel/>}</div>;
}
