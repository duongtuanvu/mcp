import React from 'react';
import {api} from './useMonitorApp.jsx';
import './admin-dashboard.css';

const number=value=>Number(value||0).toLocaleString('vi-VN');
const usd=value=>'$'+Number(value||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const statuses={completed:'Hoàn thành',failed:'Thất bại',cancelled:'Đã hủy',
  needs_review:'Cần kiểm tra',queued:'Đang chờ',claimed:'Đã nhận',running:'Đang chạy',
  waiting_approval:'Chờ duyệt',verifying:'Đang xác minh'};
const labels={openai:'ChatGPT',anthropic:'Claude',google:'Gemini',unknown:'Khác'};
const stamp=s=>s?new Date(s*1000).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
function SummaryCard({title,value,hint,icon}){
 return <div className="admin-dash-kpi">
  <div className="admin-dash-kpi-head"><span>{title}</span><span aria-hidden="true">{icon}</span></div>
  <strong>{value}</strong><small>{hint}</small>
 </div>;
}
function ActivityChart({points,metric}){
 const max=Math.max(1,...points.map(x=>Number(metric==='cost'?x.costUsd:x.jobs)||0));
 return <div className="admin-dash-chart" role="img" aria-label={metric==='cost'?'Biểu đồ chi phí USD theo thời gian':'Biểu đồ số lượng AI Jobs theo thời gian'}>
  {points.map(p=>{
   const value=Number(metric==='cost'?p.costUsd:p.jobs)||0;
   return <div key={p.bucket} className="admin-dash-bar-slot"
    title={p.label+': '+(metric==='cost'?usd(value):number(value)+' jobs')}>
    <div className="admin-dash-bar" style={{height:(value>0?Math.max(4,value/max*100):0)+'%'}}/>
    <span>{p.label}</span>
   </div>;
  })}
 </div>;
}
export default function AdminDashboard({navigate}){
 const [period,setPeriod]=React.useState('7d');
 const [metric,setMetric]=React.useState('jobs');
 const [data,setData]=React.useState(null),[error,setError]=React.useState('');
 const [loading,setLoading]=React.useState(false);
 const refresh=React.useCallback(async(signal)=>{
  setLoading(true);
  try{
   const result=await api('/api/admin/dashboard?period='+encodeURIComponent(period),{timeout:20000});
   if(!signal.cancelled){setData(result);setError('');}
  }catch(e){if(!signal.cancelled)setError(e.message==='forbidden'?'Không có quyền xem Dashboard.':'Không tải được Dashboard: '+e.message)}
  finally{if(!signal.cancelled)setLoading(false)}
 },[period]);
 React.useEffect(()=>{
  const token={cancelled:false};
  void refresh(token);
  // Background mobile tabs must not keep querying D1/DO every minute.
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh(token)};
  const id=setInterval(onVisible,60000);
  document.addEventListener('visibilitychange',onVisible);
  return ()=>{
   token.cancelled=true;
   clearInterval(id);
   document.removeEventListener('visibilitychange',onVisible);
  };
 },[refresh]);
 const go=tab=>navigate({dataset:{tab}});
 return <div className="admin-dash" id="admin-dashboard-view">
  <div className="admin-dash-header">
   <div><h1>Dashboard</h1><p>Tổng quan vận hành LinSuMi</p></div>
   <div className="admin-dash-controls">
    <select aria-label="Khoảng thời gian" value={period} onChange={event=>setPeriod(event.target.value)}>
     <option value="today">Hôm nay</option><option value="7d">7 ngày</option><option value="30d">30 ngày</option>
    </select>
    <button type="button" onClick={()=>void refresh({cancelled:false})} disabled={loading}>Làm mới</button>
   </div>
  </div>
  {error&&<div className="admin-dash-error" role="alert">{error}</div>}
  {!data?<div className="admin-dash-empty">{loading?'Đang tải dữ liệu Dashboard…':'Chưa có dữ liệu thống kê.'}</div>:<>
   <div className="admin-dash-kpis">
    <SummaryCard title="Người dùng" value={number(data.users.total)} hint={number(data.users.new)+' đăng ký mới · '+number(data.users.active)+' hoạt động'} icon={<svg className="admin-kpi-svg" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>}/>
    <SummaryCard title="PC Online" value={number(data.pcs.online)+' / '+number(data.pcs.total)} hint={data.pcs.statusSource==='websocket'?'Theo WebSocket thực tế':'Theo tín hiệu Agent trong 75 giây'} icon={<svg className="admin-kpi-svg" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4"/></svg>}/>
    <SummaryCard title="AI Jobs" value={number(data.jobs.total)} hint={number(data.jobs.completed)+' thành công · '+number(data.jobs.failed)+' thất bại'} icon={<svg className="admin-kpi-svg" viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 10-12h-7l1-8Z"/></svg>}/>
    <SummaryCard title="Credit sử dụng" value={number(data.cost.credits)} hint={'Chi phí API: '+usd(data.cost.usd)} icon={<svg className="admin-kpi-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M14.8 9A2 2 0 0 0 13 8h-2a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-2a2 2 0 0 1-1.8-1M12 6v2m0 8v2"/></svg>}/>
   </div>
   <div className="admin-dash-two">
    <section className="admin-dash-card admin-dash-main-chart">
     <div className="admin-dash-heading"><h2>Hoạt động AI</h2>
      <div className="admin-dash-switch">
       <button type="button" className={metric==='jobs'?'selected':''} aria-pressed={metric==='jobs'} onClick={()=>setMetric('jobs')}>Jobs</button>
       <button type="button" className={metric==='cost'?'selected':''} aria-pressed={metric==='cost'} onClick={()=>setMetric('cost')}>USD</button>
      </div>
     </div>
     <ActivityChart points={data.timeline||[]} metric={metric}/>
     <div className="admin-dash-chart-summary">
      <span>Tỷ lệ thành công: <b>{data.jobs.successRate==null?'—':data.jobs.successRate+'%'}</b></span>
      <span>Đang chạy/chờ: <b>{number(data.jobs.active)}</b></span>
      <span>Tiết kiệm ước tính: <b>~{number(Math.max(0,Math.round((Number(data.jobs.completed)||0)*15/60*10)/10))} giờ</b></span>
     </div>
    </section>
    <section className="admin-dash-card">
     <div className="admin-dash-heading"><h2>Cảnh báo vận hành</h2><span className="admin-dash-muted">Theo trạng thái hiện tại</span></div>
     <div className="admin-dash-alerts">
      <div><span>PC offline</span><strong>{number(data.alerts.offlinePcs)}</strong></div>
      <div><span>Jobs lỗi trong kỳ</span><strong>{number(data.alerts.failedJobs)}</strong></div>
      <div><span>User dưới 10 credit</span><strong>{number(data.alerts.lowCreditUsers)}</strong></div>
      <div><span>PC cần chú ý*</span><strong>{number(data.alerts.unhealthyPcs)}</strong></div>
     </div>
     <small className="admin-dash-footnote">* Tính trong danh sách {number(data.pcs.shown)} PC gần nhất.</small>
     <button className="admin-dash-link" type="button" onClick={()=>go('logs')}>Xem nhật ký Jobs</button>
    </section>
   </div>
   <div className="admin-dash-two">
    <section className="admin-dash-card">
     <div className="admin-dash-heading"><h2>Token và chi phí</h2></div>
     <div className="admin-dash-token-grid">
      <div><small>Input</small><b>{number(data.cost.inputTokens)}</b></div>
      <div><small>Output</small><b>{number(data.cost.outputTokens)}</b></div>
      <div><small>Cache</small><b>{number(data.cost.cacheTokens)}</b></div>
     </div>
     <div className="admin-dash-heading admin-dash-subheading"><h3>Provider / Model</h3></div>
     <div className="admin-dash-models">
      {(data.models||[]).length?data.models.map(m=><div className="admin-dash-model" key={m.provider+':'+m.model}>
       <span><b>{labels[m.provider]||m.provider}</b><small title={m.model}>{m.model}</small></span>
       <span className="admin-dash-model-stats"><b>{usd(m.costUsd)}</b><small>{number(m.jobs)} jobs · {number(m.credits)} credits</small></span>
      </div>):<p className="admin-dash-muted">Chưa có Job trong kỳ.</p>}
     </div>
    </section>
    <section className="admin-dash-card">
     <div className="admin-dash-heading"><h2>PC Monitor</h2><span className="admin-dash-muted">Tối đa 20 thiết bị</span></div>
     <div className="admin-dash-pcs">
      {(data.pcs.items||[]).length?data.pcs.items.map(pc=><div className="admin-dash-pc" key={pc.id}>
       <span className={'admin-dash-status-dot'+(pc.online?' online':'')}/>
       <span className="admin-dash-pc-details"><b>{pc.name||'PC'}</b><small>{pc.owner} · {pc.version||'Chưa rõ phiên bản'}</small></span>
       <span className={'admin-dash-tag'+(pc.online?' online':'')}>{pc.online?'Online':'Offline'}</span>
      </div>):<p className="admin-dash-muted">Chưa có PC được liên kết.</p>}
     </div>
    </section>
   </div>
   <section className="admin-dash-card">
    <div className="admin-dash-heading"><h2>Jobs gần đây</h2><button className="admin-dash-link" type="button" onClick={()=>go('logs')}>Xem tất cả</button></div>
    <div className="admin-dash-table-wrap"><table className="admin-dash-table"><thead><tr>
     <th>User</th><th>Model</th><th>Trạng thái</th><th>Credit</th><th>Thời gian</th>
    </tr></thead><tbody>
     {(data.recentJobs||[]).map(job=><tr key={job.id}><td>{job.username}</td>
      <td>{job.model||'—'}</td>
      <td><span className={'admin-dash-job-status '+job.status}>{statuses[job.status]||job.status}</span></td>
      <td>{job.credits==null?'—':number(job.credits)}</td><td>{stamp(job.createdAt)}</td></tr>)}
     {!data.recentJobs?.length&&<tr><td colSpan={5}>Chưa có yêu cầu nào trong kỳ.</td></tr>}
    </tbody></table></div>
   </section>
  </>}
 </div>;
}
