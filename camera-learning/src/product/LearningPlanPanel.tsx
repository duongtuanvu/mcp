import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Profile } from '../types';
import { useProgressionStore } from '../progression/progressionStore';
import { TOPIC_LABELS } from '../learning/types';
import { SUBJECTS, LEVELS } from '../game/rules.mjs';
import { buildLearningPlan } from './learning-plan.mjs';
import './product.css';
type Task={day:number;kind:'practice'|'assess'|'reassess'|'rest';minutes:number;topic:string|null;href:string|null;correct?:number;total?:number};
type Plan={grade:number;subject:number;level:string;evidenceAt:number|null;tasks:Task[]};
export type ProductStatus={plan:'free'|'premium';expiresAt:number|null;admin:boolean;billingEnabled:false};
const subjectName=(id:number)=>SUBJECTS.find((s:{id:number})=>s.id===id)?.name||'Môn học';
const levelName=(id:string)=>LEVELS.find((s:{id:string})=>s.id===id)?.name||id;
const label=(key:string)=>TOPIC_LABELS[key]||key.replace(/-/g,' ');
function Tasks({plan,onAssess}:{plan:Plan;onAssess:()=>void}){
 return <div className="product-stack"><p>Lớp {plan.grade} · {subjectName(plan.subject)} · {levelName(plan.level)}</p>
 <p className="product-note">{plan.evidenceAt?'Dựa trên bài đánh giá phù hợp ngày '+new Date(plan.evidenceAt).toLocaleDateString('vi-VN')+'.':'Chưa có bài đánh giá phù hợp trong 30 ngày qua; bắt đầu bằng đánh giá và luyện tập chung.'}</p>
 {plan.tasks.map(t=><article key={t.day} className="product-task">
  <strong>{plan.tasks.length===1?'Hôm nay':'Ngày '+t.day} · {t.kind==='rest'?'Nghỉ / chơi tự do':t.kind==='assess'?'Đánh giá ban đầu':t.kind==='reassess'?'Đánh giá lại':t.topic?'Ôn '+label(t.topic):'Luyện tập tổng hợp'}</strong>
  {t.total!==undefined&&<p>{t.correct}/{t.total} câu đúng ở lần đánh giá gần nhất.</p>}
  {t.kind!=='rest'&&<p className="product-note">Gợi ý khoảng {t.minutes} phút, điều chỉnh theo sức của con.</p>}
  {t.kind==='practice'&&t.href&&<a className="product-button" href={t.href} target="_blank" rel="noopener noreferrer">Mở bài luyện tập</a>}
  {(t.kind==='assess'||t.kind==='reassess')&&<button className="product-button" type="button" onClick={onAssess}>Mở bài đánh giá trong báo cáo</button>}
 </article>)}
 <p className="product-note">Lộ trình tham khảo, không phải kết luận năng lực. Không thay đổi giới hạn chơi, cấp độ game, xu hoặc phần thưởng; không tự lưu trạng thái hoàn thành.</p>
 </div>;
}
export function LearningPlanPanel({profile,onAssess}:{profile:Profile;onAssess:()=>void}){
 const history=useProgressionStore(s=>s.profileId===profile.id?s.data.assessments:null);
 const [status,setStatus]=useState<ProductStatus|null>(null),[weekly,setWeekly]=useState<Plan|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;if(profile.id!=='demo')void api<ProductStatus>('product/status').then(r=>{if(alive)setStatus(r);}).catch(()=>{if(alive)setError('Chưa kiểm tra được gói tài khoản. Gợi ý hôm nay vẫn dùng được.');});return()=>{alive=false;};},[profile.id]);
 async function loadWeek(){setBusy(true);setError('');setWeekly(null);try{setWeekly(await api<Plan>('product/weekly-plan?profileId='+encodeURIComponent(profile.id)));}catch(e){setError(e instanceof Error?e.message:'Chưa tải được lộ trình.');}finally{setBusy(false);}}
 const daily=buildLearningPlan(profile,history||[],1) as Plan;
 return <div className="product-stack"><Tasks plan={daily} onAssess={onAssess}/>
 {status?.plan==='premium'&&<><button type="button" className="product-button" disabled={busy} onClick={()=>void loadWeek()}>{busy?'Đang tải…':'Tạo lộ trình 7 ngày từ dữ liệu đã đồng bộ'}</button>{weekly&&<Tasks plan={weekly} onAssess={onAssess}/>}</>}
 {status?.plan==='free'&&<p>Lộ trình 7 ngày dành cho Premium. <a href="/goi-hoc/" target="_blank" rel="noopener noreferrer">Xem gói học</a>.</p>}
 {error&&<p role="alert" className="product-note">{error}</p>}
 </div>;
}
