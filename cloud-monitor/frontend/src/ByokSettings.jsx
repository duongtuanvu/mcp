import React from 'react';
import './byok-settings.css';

const errorLabel=code=>({
 byok_encryption_unconfigured:'Hệ thống chưa cấu hình khóa mã hóa. Vui lòng liên hệ quản trị viên.',
 byok_invalid_api_key:'API Key bị nhà cung cấp từ chối (401/403).',
 byok_provider_unavailable:'Không kết nối được tới nhà cung cấp. Thử lại sau.',
 byok_no_compatible_models:'Không tìm thấy model tương thích với LinSuMi.',
 byok_key_missing:'Vui lòng lưu API Key trước khi bật.',
 byok_model_not_selected:'Vui lòng chọn model trước khi bật.',
 byok_model_not_available:'Model không còn nằm trong danh sách 10 model của provider.',
 byok_credential_unavailable:'API Key không khả dụng. Kiểm tra lại trong Settings.',
 invalid_api_key:'API Key không hợp lệ.',
 invalid_model:'Model không hợp lệ.'
})[code]||'Không thể cập nhật cấu hình API Key ('+code+').';

function diagnosticLabel(d){
 if(!d||typeof d.code!=='string'||
   !/^BYOK_PROVIDER_(?:HTTP_(?:[1-5]\d\d|UNKNOWN)|NETWORK|TIMEOUT|ABORTED|INVALID_JSON|INVALID_SCHEMA)$/.test(d.code))
  return '';
 const values=[d.code];
 if(Number.isInteger(d.httpStatus)&&d.httpStatus>=100&&d.httpStatus<=599)
  values.push('HTTP '+d.httpStatus);
 if(typeof d.providerStatus==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(d.providerStatus))
  values.push(d.providerStatus);
 if(Number.isInteger(d.page)&&d.page>=1&&d.page<=12)values.push('trang '+d.page);
 return ' [Chẩn đoán: '+values.join(' · ')+']';
}

async function request(path,method='GET',body) {
 const response=await fetch(path,{
  method,credentials:'same-origin',cache:'no-store',
  ...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})
 });
 const data=await response.json().catch(()=>({error:'invalid_response'}));
 if(!response.ok)throw Error(errorLabel(data.error||'request_failed')+diagnosticLabel(data.diagnostic));
 return data;
}

export default function ByokSettings({onChanged}) {
 const [settings,setSettings]=React.useState(null);
 const [provider,setProvider]=React.useState('openai');
 const [key,setKey]=React.useState('');
 const [setupMode,setSetupMode]=React.useState(false);
 const [busy,setBusy]=React.useState(false);
 const [message,setMessage]=React.useState('');
 const [error,setError]=React.useState('');
 const load=React.useCallback(async()=>{
  const result=await request('/api/ai/byok');
  setSettings(result);
  setProvider(p=>result.provider||p);
 },[]);
 React.useEffect(()=>{void load().catch(e=>setError(e.message));},[load]);
 const run=async(task,notice)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{
   const result=await task();
   setSettings(result);
   if(notice)setMessage(notice);
   onChanged?.();
   window.dispatchEvent(new Event('linsumi-model-changed'));
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 };
 const entry=settings?.providers?.find(p=>p.id===provider);
 const models=entry?.models||[];
 const configured=Boolean(entry?.configured);
 const chosen=settings?.provider===provider&&models.some(m=>m.model===settings.model)
  ?settings.model:models[0]?.model||'';
 const activated=Boolean(settings?.useMyApiKey);
 return <section className="byok-panel" aria-label="API Key cá nhân">
  <div className="byok-head">
   <div><strong>Use my API key</strong>
    <small>{activated?'Đang sử dụng API của bạn · Không trừ credit LinSuMi':'Đang sử dụng API và credit LinSuMi'}</small>
   </div>
   <label className="byok-switch">
    <input type="checkbox" role="switch" aria-label="Use my API key"
     checked={activated||setupMode} disabled={busy||!settings}
     onChange={e=>{
      const enabled=e.target.checked;
      if(enabled&&!configured){setSetupMode(true);return;}
      if(!enabled&&!activated){setSetupMode(false);setKey('');return;}
      void run(()=>request('/api/ai/byok/settings','PUT',{
       useMyApiKey:enabled,
       ...(enabled?{provider,model:chosen}:{})
      }),enabled?'Đã bật API Key cá nhân.':'Đã chuyển về API của LinSuMi.');
     }}/>
    <span>{activated?'ON':'OFF'}</span>
   </label>
  </div>
  <small>API Key được mã hóa trên Cloudflare và chỉ chuyển đến PC Agent khi thực hiện job của bạn.</small>
  {error&&<p className="ai-settings-error" role="alert">{error}</p>}
  {message&&<p className="byok-status" role="status">{message}</p>}
  {setupMode&&!activated&&<small role="status">Chọn provider, nhập API Key và lưu để kích hoạt chế độ API cá nhân.</small>}
  {settings&&(activated||setupMode)&&<div className="byok-fields">
   <label className="ai-settings-field">Provider
    <select value={provider} disabled={busy} onChange={e=>setProvider(e.target.value)}>
     {settings.providers.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}
    </select>
   </label>
   <div className="byok-key-status">
    <span>{configured?'Đã lưu API Key (đang được mã hóa)':'Chưa có API Key cho provider này'}</span>
    {configured&&<span className="byok-check" aria-label="Đã cấu hình">✓</span>}
   </div>
   <label className="ai-settings-field">API Key mới / thay thế
    <input type="password" autoComplete="off" value={key} disabled={busy}
     placeholder={configured?'Nhập key mới để thay thế':'Nhập API Key của bạn'}
     onChange={e=>setKey(e.target.value)}/>
   </label>
   <div className="byok-actions">
    <button type="button" disabled={busy||!key.trim()} onClick={()=>
     void run(async()=>{
      const result=await request('/api/ai/byok/key','PUT',{provider,apiKey:key});
      setKey('');
      if(setupMode&&!activated){
       const initial=result.providers.find(p=>p.id===provider)?.models?.[0]?.model;
       if(!initial)throw Error('Không tìm thấy model khả dụng để kích hoạt API cá nhân.');
       const switched=await request('/api/ai/byok/settings','PUT',{useMyApiKey:true,provider,model:initial});
       setSetupMode(false);
       return switched;
      }
      return result;
     },'Đã kiểm tra, mã hóa và lưu API Key. Danh sách 10 model đã cập nhật.')
    }>Kiểm tra & lưu Key</button>
    <button type="button" disabled={busy||!configured}
     onClick={()=>void run(()=>request('/api/ai/byok/models/refresh','POST',{provider}),
       'Đã cập nhật tối đa 10 model mới nhất.')}>Refresh models</button>
    {configured&&<button type="button" className="byok-delete" disabled={busy}
      onClick={()=>{
       if(!window.confirm('Xóa API Key của '+entry.label+'? Job chưa chạy sẽ không dùng được key cũ.'))return;
       void run(()=>request('/api/ai/byok/key','DELETE',{provider}),'Đã xóa key của provider.');
      }}>Xóa Key</button>}
   </div>
   {configured&&<label className="ai-settings-field">Model · Tối đa 10
     <select disabled={busy||!models.length} value={chosen}
      onChange={e=>{
       const model=e.target.value;
       if(!activated){
        setMessage('Bật Use my API key để chọn model cho job.');return;
       }
       void run(()=>request('/api/ai/byok/settings','PUT',{useMyApiKey:true,provider,model}),
        'Đã chọn '+model);
      }}>
      {models.map(m=><option key={m.model} value={m.model}>{m.display_name||m.model}</option>)}
     </select>
    </label>}
   {activated&&configured&&settings.provider!==provider&&<button type="button" disabled={busy||!chosen}
    onClick={()=>void run(()=>request('/api/ai/byok/settings','PUT',{
     useMyApiKey:true,provider,model:chosen
    }),'Đã chuyển sang '+entry.label)}>Sử dụng provider này</button>}
   <small>Chỉ model tương thích runtime được hiển thị. Chi phí API do nhà cung cấp tính trực tiếp vào tài khoản của bạn.</small>
  </div>}
 </section>;
}
