import React from 'react';
import ByokSettings from './ByokSettings.jsx';
import './ai-model-settings.css';

const api=async(path,method='GET',data)=>{
 const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',
  ...(data===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(data)})});
 const value=await response.json();
 if(!response.ok){
  if(value.error==='provider_api_key_missing')throw Error('Worker chưa có '+(value.secretName||'API key')+'. Vào Cloudflare Worker → Settings → Variables and Secrets, thêm key rồi tải lại trang.');
  if(value.error==='official_models_auth_failed')throw Error('API key '+(value.secretName||'')+' bị từ chối (401/403). Kiểm tra lại secret hoặc quyền truy cập API.');
  if(value.error==='official_models_sync_failed')throw Error('Đồng bộ model thất bại. Kiểm tra API key, quyền provider và kết nối mạng Worker.');
  if(['model_pricing_unavailable','model_pricing_invalid_response'].includes(value.error))throw Error('Không lấy được bảng giá LiteLLM, không đồng bộ.');
  if(value.error==='no_models_with_complete_pricing')throw Error('Không có model nào đủ cả 3 giá Input/Output/Cache Read.');
  throw Error(value.error||'HTTP_'+response.status);
 }
 return value;
};
const priceLabel=n=>typeof n==='number'&&Number.isFinite(n)?'$'+new Intl.NumberFormat('en-US',{maximumFractionDigits:8}).format(n):'—';
const ModelPrices=({model})=><div className="ai-model-price-group">
 {[
  ['Input',model.input_usd_per_million],
  ['Output',model.output_usd_per_million],
  ['Cache',model.cache_read_usd_per_million]
 ].map(([label,value])=><span className="ai-model-price-item" key={label}>
  <small>{label}</small><strong>{priceLabel(value)}</strong>
 </span>)}
</div>;
export default function AiModelSettings({account,logged,notify}){
 const [mine,setMine]=React.useState(null),[admin,setAdmin]=React.useState(null);
 const [users,setUsers]=React.useState([]),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const [syncNotice,setSyncNotice]=React.useState('');
 const [credits,setCredits]=React.useState(null),[creditSettings,setCreditSettings]=React.useState(null);
 const [creditBusy,setCreditBusy]=React.useState(false);
 const [piRuntime,setPiRuntime]=React.useState(null);
 const isAdmin=Boolean(account?.isAdmin);
 const refresh=React.useCallback(async()=>{
  const [models,credit]=await Promise.all([api('/api/ai/models'),api('/api/ai/credits')]);
  setMine(models);setCredits(credit);
  if(isAdmin){
   const [catalog,people]=await Promise.all([api('/api/admin/ai/models'),api('/api/admin/ai/users')]);
   setAdmin(catalog);setUsers(people.users||[]);
   const [creditConfig,runtimeConfig]=await Promise.all([api('/api/admin/ai/credits'),api('/api/admin/ai/runtime')]);
   setCreditSettings(creditConfig);setPiRuntime(runtimeConfig);
  }
 },[isAdmin]);
 React.useEffect(()=>{if(!logged)return;refresh().catch(e=>setError(e.message));},[logged,refresh]);
 React.useEffect(()=>{
  if(!logged)return;
  const reload=()=>refresh().catch(e=>setError(e.message));
  window.addEventListener('linsumi-model-changed',reload);
  return()=>window.removeEventListener('linsumi-model-changed',reload);
 },[logged,refresh]);
 const update=async(path,method,data)=>{
  if(busy)return;setBusy(true);setError('');
  try{await api(path,method,data);await refresh();}
  catch(e){setError(e.message);notify?.('Cập nhật AI: '+e.message,true);}
  finally{setBusy(false);}
 };
 const syncModels=async provider=>{
  if(busy)return;setBusy(true);setError('');setSyncNotice('');
  try{
   const result=await api('/api/admin/ai/models/sync','POST',{provider});
   await refresh();
   setSyncNotice('Đã đồng bộ '+result.count+'/'+result.total+' model có đủ 3 giá; bỏ qua '+result.skipped+' model.');
  }catch(e){setError(e.message);notify?.('Cập nhật model: '+e.message,true);}
  finally{setBusy(false);}
 };
 const saveCredits=async event=>{
  event.preventDefault();
  if(creditBusy||!creditSettings)return;
  setCreditBusy(true);setError('');
  try{
   const settings=await api('/api/admin/ai/credits','PUT',creditSettings);
   setCreditSettings({rate:settings.rate,defaultCredit:settings.defaultCredit});
   notify?.('Đã lưu cấu hình Credit.');
  }catch(e){setError(e.message);notify?.('Lưu Credit: '+e.message,true);}
  finally{setCreditBusy(false);}
 };
 const selection=mine?.selection,choice=selection?selection.provider+':'+selection.model:'';
 const available=!selection||mine?.models?.some(x=>x.provider===selection.provider&&x.model===selection.model);
 const def=admin?.defaultModel,hasDefault=Boolean(def?.provider&&def?.model);
 const keyNames={openai:'OPENAI_MODELS_API_KEY',anthropic:'ANTHROPIC_MODELS_API_KEY',google:'GEMINI_MODELS_API_KEY'};
 return <div className="ai-settings-panel">
  <strong>Model của tôi</strong>
  {!isAdmin&&<ByokSettings onChanged={()=>void refresh().catch(e=>setError(e.message))}/>}
  {credits&&!mine?.useMyApiKey&&<div className="ai-credit-balance" aria-live="polite">
   Credit còn lại: <strong>{Number(credits.balanceCredits).toLocaleString('vi-VN')}</strong>
   <small>Yêu cầu tối thiểu {credits.minCreditsToSend} credit để gửi prompt.</small>
  </div>}
  {!mine?.useMyApiKey&&<small>Chưa chọn model sẽ sử dụng Global Default.</small>}
  {error&&<p className="ai-settings-error" role="alert">{error}</p>}
  {syncNotice&&<p className="ai-settings-sync-notice" role="status">{syncNotice}</p>}
  {!mine&&<small>Đang tải model…</small>}
  {mine&&<label className="ai-settings-field">Chọn model
   <select value={available?choice:'invalid'} disabled={busy} aria-label="AI model của tôi"
    onChange={e=>{const value=e.target.value;
     if(!value)return void update('/api/ai/models/selection','PUT',{provider:null,model:null});
     const i=value.indexOf(':');void update('/api/ai/models/selection','PUT',{provider:value.slice(0,i),model:value.slice(i+1)});
    }}>
    {!mine.useMyApiKey&&<option value="">Global Default</option>}
    {!available&&<option value="invalid">Model đã chọn hiện không khả dụng</option>}
    {(mine.providers||[]).map(p=><optgroup key={p.id} label={p.label}>
     {(mine.models||[]).filter(x=>x.provider===p.id).map(x=><option key={x.model} value={p.id+':'+x.model}>
      {x.display_name||x.model}{p.id==='google'&&!mine.piEnabled?' · Cần bật Pi Runtime':''}
     </option>)}
    </optgroup>)}
   </select>
  </label>}
  {mine&&<small>{mine.useMyApiKey?'BYOK · Không sử dụng credit LinSuMi.':'Default: '+(mine.defaultModel?.model||'Chưa cấu hình')+' · Runtime: '+(mine.piEnabled?'Pi SDK (model theo provider)':'Codex SDK / Claude SDK theo provider')+'.'}</small>}
  {isAdmin&&<section className="ai-admin-settings">
   <h3>Admin Dashboard · AI Runtime</h3>
   <label className="ai-settings-field">
    <span><strong>Pi Agent Runtime</strong> — Áp dụng toàn hệ thống</span>
    <span><input type="checkbox" role="switch" aria-label="Bật Pi Agent Runtime"
      checked={Boolean(piRuntime?.piEnabled)} disabled={busy||!piRuntime}
      onChange={e=>void update('/api/admin/ai/runtime','PUT',{piEnabled:e.target.checked})}/>
     {piRuntime?.piEnabled?' ON — OpenAI, Claude, Gemini qua Pi':' OFF — OpenAI qua Codex, Claude qua Claude SDK'}</span>
   </label>
   <small>Chỉ tác động đến job mới; job đang chạy giữ runtime snapshot. Gemini cần Pi ON.</small>
   <h3>Admin Dashboard · Credit</h3>
   {creditSettings&&<form className="ai-credit-admin-form" onSubmit={saveCredits}>
    <label>Rate <input type="number" min="0.000001" step="any" required disabled={creditBusy}
      value={creditSettings.rate} onChange={e=>setCreditSettings(s=>({...s,rate:Number(e.target.value)}))}/></label>
    <label>Credit mặc định cho user mới <input type="number" min="0" max="1000000000" step="1" required disabled={creditBusy}
      value={creditSettings.defaultCredit} onChange={e=>setCreditSettings(s=>({...s,defaultCredit:Number(e.target.value)}))}/></label>
    <button type="submit" disabled={creditBusy}>Lưu Credit</button>
   </form>}
   <small>Rate nhân với credit đã quy đổi từ USD; credit trừ được làm tròn lên mỗi Job. User mới nhận Credit mặc định.</small>
   <h3>Admin Dashboard · AI Providers</h3>
   <small>Giá tham khảo từ LiteLLM: USD / 1M tokens · Cache là Cache Read, không bao gồm Cache Write và phụ phí.</small>
   {!admin&&<small>Đang tải cấu hình Admin…</small>}
   {(admin?.providers||[]).map(p=><section key={p.id} className="ai-provider-settings">
    <div className="ai-provider-head">
     <div><strong>{p.label}</strong><small>{def?.provider===p.id?'Default: '+def.model:(admin.models||[]).filter(x=>x.provider===p.id).length+' model'}</small></div>
     <label><input type="checkbox" checked={Boolean(p.enabled)} disabled={busy}
       onChange={e=>void update('/api/admin/ai/providers','POST',{provider:p.id,enabled:e.target.checked})}/> Bật provider</label>
     <button disabled={busy||admin.apiKeysConfigured?.[p.id]===false} type="button"
      onClick={()=>void syncModels(p.id)}>
      {admin.apiKeysConfigured?.[p.id]===false?'Thiếu API key':'Cập nhật model'}
     </button>
    </div>
    {admin.apiKeysConfigured?.[p.id]===false&&<small role="status">
      Chưa có Worker Secret <strong>{keyNames[p.id]}</strong>. Vào Cloudflare Worker → Settings → Variables and Secrets để thêm key, rồi tải lại trang.
    </small>}
    {(admin.models||[]).filter(x=>x.provider===p.id).map(x=>{
      const isDefault=def?.provider===p.id&&def?.model===x.model;
      return <div key={x.model} className="ai-model-settings-row">
       <div className="ai-model-settings-name"><strong>{x.display_name||x.model}</strong><small>{x.model}</small>
        <ModelPrices model={x}/>
        <small className="ai-model-price-caption">{x.pricing_updated_at?'USD / 1M · LiteLLM · '+new Date(x.pricing_updated_at*1000).toLocaleDateString('vi-VN'):'Model cũ chưa có đủ giá'}</small>
       </div>
       <label><input type="checkbox" checked={Boolean(x.enabled)} disabled={busy}
        onChange={e=>void update('/api/admin/ai/models/toggle','POST',{provider:p.id,model:x.model,enabled:e.target.checked})}/> Bật</label>
       {(!hasDefault||isDefault)&&<label><input type="checkbox" checked={isDefault} disabled={busy||!p.enabled||!x.enabled}
        onChange={e=>void update('/api/admin/ai/default','POST',e.target.checked?{provider:p.id,model:x.model}:{provider:null,model:null})}/> Default</label>}
      </div>;
    })}
   </section>)}
   <h3>Vai trò người dùng</h3>
   {users.map(u=><div key={u.id} className="ai-model-settings-row">
    <span className="ai-model-settings-name">{u.username}</span>
    <select aria-label={'Vai trò '+u.username} value={u.role} disabled={busy||u.username===account?.username}
     onChange={e=>void update('/api/admin/ai/users/role','POST',{userId:u.id,role:e.target.value})}>
     <option value="member">member</option><option value="admin">admin</option>
    </select>
   </div>)}
  </section>}
 </div>;
}
