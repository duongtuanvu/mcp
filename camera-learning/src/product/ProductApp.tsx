import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { ProductStatus } from './LearningPlanPanel';
import './product.css';

const msg=(e:unknown)=>e instanceof Error?e.message:'Có lỗi xảy ra.';
const date=(n:number)=>new Date(n).toLocaleString('vi-VN');
export function ProductApp(){
 const [status,setStatus]=useState<ProductStatus|null>(null),[error,setError]=useState(''),[login,setLogin]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{let alive=true;void api<ProductStatus>('product/status').then(r=>{if(alive)setStatus(r);}).catch(e=>{if(alive){if(e instanceof ApiError&&e.status===401)setLogin(true);else setError(msg(e));}}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);
 return <div className="product-stack"><section className="portal-card product-stack"><h2>Gói tài khoản của bạn</h2>{loading&&<p role="status">Đang kiểm tra…</p>}{login&&<><p>Đăng nhập tài khoản phụ huynh rồi quay lại để kiểm tra gói.</p><a className="cta" href="/choi/">Đăng nhập</a></>}{status&&<><p><strong>{status.plan==='premium'?'Premium đang hoạt động':'Free'}</strong>{status.expiresAt&&status.plan==='premium'?' · Hạn '+date(status.expiresAt):''}</p><p>Vào báo cáo của bé để xem lộ trình học.</p><a className="cta" href="/choi/">Vào học và chơi</a></>}{error&&<><p role="alert">{error}</p><button className="product-button" onClick={()=>location.reload()}>Thử lại</button></>}</section></div>;
}
