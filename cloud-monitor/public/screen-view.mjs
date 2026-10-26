// Read-only screen viewer. Requests stop and image memory is released on logout or tab hide.
export function createScreenView({api,el,notice}){
 let timer=null,generation=0,active=false,imageUrl=null,inflight=null;
 const labels={sharing:'Đang xem màn hình trực tiếp',ready:'PC sẵn sàng · đang chờ hình ảnh',paused:'Đã tạm dừng chia sẻ trên PC',locked:'PC đang khóa màn hình',unavailable:'Chưa đọc được màn hình PC',offline:'PC chưa kết nối',connecting:'Đang kết nối với PC'};
 function clearImage(){if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=null;el('screen-image').removeAttribute('src');el('screen-image').hidden=true;el('screen-empty').hidden=false}
 function stop(){active=false;generation++;clearTimeout(timer);inflight?.abort();inflight=null;clearImage()}
 async function refresh(){
  if(!active||document.hidden)return;
  const own=generation,id=el('screen-device').value;
  if(!id){el('screen-status').textContent='Chưa có PC để xem';return}
  const control=new AbortController();inflight=control;
  try{
   const status=await api('/api/screen/'+id+'/status');if(own!==generation)return;
   el('screen-status').textContent=labels[status.state]||labels.offline;
   el('screen-empty').textContent=labels[status.state]||labels.offline;
   if(['paused','locked','unavailable','offline'].includes(status.state)){clearImage();return}
   const response=await fetch('/api/screen/'+id+'/frame',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.any([control.signal,AbortSignal.timeout(7000)])});
   if(own!==generation)return;
   if(response.status===204){clearImage();return}
   if(!response.ok)throw Error('screen_unavailable');
   const blob=await response.blob();if(own!==generation)return;
   if(blob.type!=='image/jpeg'||blob.size>393216)throw Error('invalid_screen_frame');
   const next=URL.createObjectURL(blob),preview=new Image();preview.src=next;try{await preview.decode()}catch(e){URL.revokeObjectURL(next);throw e}if(own!==generation){URL.revokeObjectURL(next);return}const previous=imageUrl;imageUrl=next;el('screen-image').src=next;el('screen-image').hidden=false;el('screen-empty').hidden=true;if(previous)URL.revokeObjectURL(previous);
   el('screen-status').textContent=labels.sharing+' · '+new Date().toLocaleTimeString('vi-VN');
  }catch{if(own===generation){clearImage();el('screen-status').textContent='Đang chờ kết nối lại với PC'}}
  finally{if(inflight===control)inflight=null;if(own===generation&&active&&!document.hidden)timer=setTimeout(refresh,1000)}
 }
 function start(devices){stop();const select=el('screen-device'),previous=select.value;select.replaceChildren();for(const d of devices)select.add(new Option(d.display_name,d.id));if(devices.some(d=>d.id===previous))select.value=previous;active=true;void refresh()}
 el('screen-device').addEventListener('change',()=>{generation++;inflight?.abort();clearTimeout(timer);clearImage();void refresh()});
 document.addEventListener('visibilitychange',()=>{generation++;inflight?.abort();clearTimeout(timer);clearImage();if(active&&!document.hidden)void refresh()});
 el('screen-fullscreen').addEventListener('click',()=>{el('screen-stage').requestFullscreen?.().catch(()=>notice('Trình duyệt chưa cho phép xem toàn màn hình.',true))});
 return {start,stop};
}

export function renderConnections({items,target,api,notice,pending=false}){
 target.replaceChildren();
 const make=(tag,text,cls)=>{const element=document.createElement(tag);element.textContent=text;if(cls)element.className=cls;return element};
 for(const item of items){
  const card=make('article','','connection-card'),name=make('strong',item.display_name),url=make('code',item.mcp_url||'Đang chuẩn bị địa chỉ MCP','mcp-url');
  const token=make('code',item.has_token?'••••••••••••••••••••••••':'Chưa có token','mcp-token'),actions=make('div','','connection-actions');
  const copyUrl=make('button','Sao chép URL','outline small');copyUrl.type='button';copyUrl.disabled=!item.mcp_url;
  copyUrl.addEventListener('click',()=>navigator.clipboard.writeText(item.mcp_url).then(()=>notice('Đã sao chép URL MCP.')).catch(()=>notice('Trình duyệt chưa cho phép sao chép.',true)));
  const reveal=make('button','Hiện token','outline small'),copy=make('button','Sao chép token','outline small');reveal.type=copy.type='button';reveal.disabled=copy.disabled=pending||!item.has_token;
  let revealed=false;
  reveal.addEventListener('click',async()=>{try{if(revealed){token.textContent='••••••••••••••••••••••••';reveal.textContent='Hiện token';revealed=false;return}const r=await api('/api/connections/'+item.device_id+'/reveal',{method:'POST',data:{}});if(!target.contains(card))return;token.textContent=r.token;reveal.textContent='Ẩn token';revealed=true}catch{notice('Chưa lấy được token. Vui lòng thử lại.',true)}});
  copy.addEventListener('click',async()=>{try{const r=await api('/api/connections/'+item.device_id+'/reveal',{method:'POST',data:{}});if(!target.contains(card))return;await navigator.clipboard.writeText(r.token);notice('Đã sao chép token MCP.')}catch{notice('Chưa sao chép được token. Vui lòng thử lại.',true)}});
  actions.append(copyUrl,reveal,copy);card.append(name,make('span','URL MCP','minor'),url,make('span','Token','minor'),token,actions);
  if(pending)card.append(make('p','Lưu tên tài khoản và mật khẩu mới để sử dụng token và mở Monitor.','minor'));
  target.append(card);
 }
 if(!items.length)target.append(make('p','PC đang được liên kết với tài khoản.','minor'));
}
