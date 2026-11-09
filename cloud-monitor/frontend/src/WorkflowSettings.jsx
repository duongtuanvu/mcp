import React from 'react';
import './workflows.css';

const request=async(path,method='GET',payload)=>{
 const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',
  ...(payload===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(payload)})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||'HTTP '+response.status);
 return data;
};
const slugify=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .replace(/[^a-z0-9 -]/g,'').trim().replace(/\s+/g,'-').slice(0,40);
const empty={name:'',slug:'',description:'',enabled:true};
const errors={
 workflow_slug_exists:'Tên gọi @ này đã được sử dụng.',
 workflow_version_conflict:'Workflow đã thay đổi ở một nơi khác. Tải lại trước khi lưu.',
 invalid_workflow:'Nhập tên, mã gọi @ (2–40 ký tự chữ thường/số/-) và mô tả tối đa 6000 ký tự.',
 workflow_limit_reached:'Giới hạn 100 Workflow mỗi tài khoản.',
 invalid_workflow_policy:'Prompt Admin phải có nội dung và không vượt 4000 ký tự.'
};
export default function WorkflowSettings({account,logged,notify}){
 const [items,setItems]=React.useState([]);
 const [editing,setEditing]=React.useState(null);
 const [draft,setDraft]=React.useState(empty);
 const [policy,setPolicy]=React.useState(null);
 const [busy,setBusy]=React.useState(false),[loading,setLoading]=React.useState(false),[error,setError]=React.useState('');
 const [confirmDelete,setConfirmDelete]=React.useState(null);
 const admin=account?.isAdmin===true;
 const refresh=React.useCallback(async()=>{
  const mine=await request('/api/ai/workflows');
  setItems(mine.workflows||[]);
  if(admin)setPolicy(await request('/api/admin/workflow-prompt'));
 },[admin]);
 React.useEffect(()=>{
  if(!logged){setItems([]);setPolicy(null);setEditing(null);return}
  let ignore=false;
  setLoading(true);
  const load=async()=>{
   const mine=await request('/api/ai/workflows');
   if(!ignore)setItems(mine.workflows||[]);
   if(admin){const p=await request('/api/admin/workflow-prompt');if(!ignore)setPolicy(p)}
  };
  load().catch(e=>{if(!ignore)setError(e.message)}).finally(()=>{if(!ignore)setLoading(false)});
  return()=>{ignore=true};
 },[logged,admin]);
 const save=async()=>{
  if(busy)return;
  setBusy(true);setError('');
  try{
   const v={...draft,enabled:Boolean(draft.enabled)};
   await request(editing?.id?'/api/ai/workflows/'+editing.id:'/api/ai/workflows',editing?.id?'PUT':'POST',
    {...v,...(editing?.id?{version:editing.version}:{})});
   await refresh();setEditing(null);setDraft(empty);
   window.dispatchEvent(new Event('linsumi-workflows-changed'));
   notify?.('Đã lưu Workflow');
  }catch(e){setError(errors[e.message]||e.message)}
  finally{setBusy(false)}
 };
 const remove=async()=>{
  if(!confirmDelete||busy)return;
  setBusy(true);setError('');
  try{
   await request('/api/ai/workflows/'+confirmDelete,'DELETE');
   await refresh();setConfirmDelete(null);
   window.dispatchEvent(new Event('linsumi-workflows-changed'));
  }catch(e){setError(errors[e.message]||e.message)}
  finally{setBusy(false)}
 };
 const savePolicy=async()=>{
  if(busy||!policy)return;
  setBusy(true);setError('');
  try{
   const result=await request('/api/admin/workflow-prompt','PUT',{prompt:policy.prompt});
   setPolicy(result);notify?.('Đã lưu Workflow System Prompt');
  }catch(e){setError(errors[e.message]||e.message)}
  finally{setBusy(false)}
 };
 return <div className="workflow-settings">
  {error&&<p className="workflow-error" role="alert">{error}</p>}
  <div className="workflow-header">
   <small>Mỗi Workflow là một hướng dẫn nhiều bước. Gõ @mã-workflow trong Chat để chạy.</small>
   {!editing&&<button className="workflow-primary" type="button" onClick={()=>{setEditing({});setDraft(empty);setError('')}}>+ Tạo mới</button>}
  </div>
  {loading&&<small>Đang tải Workflow…</small>}
  {editing&&<form className="workflow-editor" onSubmit={e=>{e.preventDefault();void save()}}>
   <label>Tên Workflow<input required maxLength={100} value={draft.name}
    placeholder="Kiểm tra tin nhắn Zalo" onChange={e=>{
     const name=e.target.value;
     setDraft(x=>({...x,name,slug:editing?.id?x.slug:slugify(name)}));
    }}/></label>
   <label>Mã gọi trong Chat<input required maxLength={40} value={draft.slug}
    placeholder="kiem-tra-zalo" autoCapitalize="none" onChange={e=>setDraft(x=>({...x,slug:e.target.value.toLowerCase()}))}/></label>
   <label>Mô tả các bước<textarea required rows={8} maxLength={6000}
    placeholder={'1. Mở Zalo Web\n2. Tìm nickname AAA\n3. Đọc tin nhắn gần nhất\n4. Tổng hợp kết quả'}
    value={draft.description} onChange={e=>setDraft(x=>({...x,description:e.target.value}))}/></label>
   <label className="workflow-check"><input type="checkbox" checked={draft.enabled}
    onChange={e=>setDraft(x=>({...x,enabled:e.target.checked}))}/> Active</label>
   <div className="workflow-actions">
    <button type="button" onClick={()=>{setEditing(null);setError('')}}>Hủy</button>
    <button type="submit" className="workflow-primary" disabled={busy}>{busy?'Đang lưu…':'Lưu Workflow'}</button>
   </div>
  </form>}
  {!editing&&!loading&&(!items.length?<small>Chưa có Workflow.</small>:
   <div className="workflow-list">{items.map(item=><div className="workflow-entry" key={item.id}>
    <div className="workflow-entry-content"><strong>{item.name}</strong>
     <code>@{item.slug}</code><small>{item.description.slice(0,110)}{item.description.length>110?'…':''}</small>
     {!item.enabled&&<small>Đang tắt</small>}
    </div>
    <div className="workflow-actions">
     <button type="button" onClick={()=>{setEditing(item);setDraft({name:item.name,slug:item.slug,description:item.description,enabled:Boolean(item.enabled)});setError('')}}>Sửa</button>
     <button type="button" onClick={()=>setConfirmDelete(item.id)}>Xóa</button>
    </div>
   </div>)}</div>)}
  {confirmDelete&&<div className="workflow-confirm" role="group">
   <span>Xóa Workflow này? Các job đã tạo vẫn giữ nội dung snapshot.</span>
   <div className="workflow-actions"><button type="button" onClick={()=>setConfirmDelete(null)}>Hủy</button>
    <button type="button" disabled={busy} onClick={()=>void remove()}>Xác nhận xóa</button></div>
  </div>}
  {admin&&policy&&<section className="workflow-admin">
   <h3>Admin · Workflow System Prompt</h3>
   <small>Áp dụng cho Workflow mới chạy. Quy tắc dừng và quyền tool của LinSuMi không thể bị prompt này vô hiệu hóa. Đây là hướng dẫn cho AI, không phải bảo đảm tuyệt đối.</small>
   <textarea aria-label="Workflow System Prompt" rows={9} maxLength={4000} value={policy.prompt}
    onChange={e=>setPolicy(p=>({...p,prompt:e.target.value}))}/>
   <div className="workflow-actions"><small>Version {policy.version}</small>
    <button type="button" className="workflow-primary" disabled={busy} onClick={()=>void savePolicy()}>Lưu System Prompt</button></div>
  </section>}
 </div>;
}
