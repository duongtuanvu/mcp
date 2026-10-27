// Live viewing starts only after the account owner presses Play on Home.
export function createScreenView({api,el,notice}){
 let timer=null,controlsTimer=null,generation=0,available=false,visible=true,imageUrl=null,inflight=null,watch=null;
 const panel=el('screen-stage').closest('.screen-panel'),stage=el('screen-stage'),controlButton=el('screen-toggle'),full=el('screen-fullscreen');
 const labels={sharing:'Đang xem màn hình trực tiếp',ready:'PC sẵn sàng · đang chờ hình ảnh',paused:'Đã tạm dừng chia sẻ trên PC',locked:'PC đang khóa màn hình',unavailable:'Chưa đọc được màn hình PC',offline:'PC chưa kết nối',connecting:'Đang kết nối với PC',stopped:'Nhấn Play để xem trực tiếp'};
 function controls(show){clearTimeout(controlsTimer);stage.classList.toggle('show-controls',show);controlButton.tabIndex=show?0:-1;if(show&&watch)controlsTimer=setTimeout(()=>controls(false),2500)}
 function clearImage(){if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=null;el('screen-image').removeAttribute('src');el('screen-image').hidden=true;el('screen-empty').hidden=false}
 function stoppedUI(){panel.dataset.screenState='stopped';stage.dataset.playing='false';controlButton.disabled=!available||!el('screen-device').value;controlButton.setAttribute('aria-label','Bắt đầu xem trực tiếp');el('screen-control-icon').setAttribute('href','#icon-play');el('screen-control-label').textContent='Play';el('screen-status').textContent=el('screen-empty').textContent=available?labels.stopped:'Chưa có PC để xem';controls(true)}
 function stopRequest(old){if(!old)return Promise.resolve();return fetch('/api/screen/'+old.deviceId+'/stop',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({viewerId:old.viewerId}),signal:AbortSignal.timeout(5000)}).catch(()=>{})}
 function stop({fullscreen=true}={}){const old=watch;watch=null;generation++;clearTimeout(timer);inflight?.abort();inflight=null;clearImage();stoppedUI();if(fullscreen)leaveFullscreen();return stopRequest(old)}
 function setVisible(value){visible=value;if(!value)void stop()}
 async function play(){
  if(watch||!available||!visible||document.hidden||!el('screen-device').value)return;
  const own=++generation,current={deviceId:el('screen-device').value,viewerId:crypto.randomUUID()};watch=current;
  stage.dataset.playing='true';controlButton.setAttribute('aria-label','Dừng xem trực tiếp');el('screen-control-icon').setAttribute('href','#icon-pause');el('screen-control-label').textContent='Pause';controls(false);panel.dataset.screenState='connecting';el('screen-status').textContent=el('screen-empty').textContent=labels.connecting;
  try{const response=await fetch('/api/screen/'+current.deviceId+'/play',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({viewerId:current.viewerId}),signal:AbortSignal.timeout(7000)});if(own!==generation)return;if(!response.ok)throw Error('play_failed');void refresh()}
  catch{if(own===generation){void stop({fullscreen:false});notice('Chưa bắt đầu được Live. Nhấn Play để thử lại.',true)}}
 }
 async function refresh(){
  if(!watch||!visible||document.hidden)return;
  const own=generation,current=watch,control=new AbortController();inflight=control;
  const options={credentials:'same-origin',cache:'no-store',headers:{'x-monitor-viewer':current.viewerId},signal:AbortSignal.any([control.signal,AbortSignal.timeout(7000)])};
  try{
   const statusResponse=await fetch('/api/screen/'+current.deviceId+'/status',options);if(own!==generation)return;
   if([401,403,404].includes(statusResponse.status)){void stop();return}if(!statusResponse.ok)throw Error('screen_unavailable');
   const status=await statusResponse.json();if(own!==generation)return;if(status.state==='stopped'){void stop({fullscreen:false});return}
   panel.dataset.screenState=status.state;el('screen-status').textContent=el('screen-empty').textContent=labels[status.state]||labels.offline;
   if(['paused','locked','unavailable','offline'].includes(status.state)){clearImage();return}
   const response=await fetch('/api/screen/'+current.deviceId+'/frame',options);if(own!==generation)return;
   if(response.status===204){clearImage();return}if(!response.ok)throw Error('screen_unavailable');
   const blob=await response.blob();if(own!==generation)return;if(blob.type!=='image/jpeg'||blob.size>393216)throw Error('invalid_screen_frame');
   const next=URL.createObjectURL(blob),preview=new Image();preview.src=next;try{await preview.decode()}catch(e){URL.revokeObjectURL(next);throw e}if(own!==generation){URL.revokeObjectURL(next);return}
   const previous=imageUrl;imageUrl=next;el('screen-image').src=next;el('screen-image').hidden=false;el('screen-empty').hidden=true;if(previous)URL.revokeObjectURL(previous);
   el('screen-status').textContent=labels.sharing+' · '+new Date().toLocaleTimeString('vi-VN');
  }catch{if(own===generation){clearImage();el('screen-status').textContent='Đang chờ kết nối lại với PC';panel.dataset.screenState='connecting'}}
  finally{if(inflight===control)inflight=null;if(own===generation&&watch&&visible&&!document.hidden)timer=setTimeout(refresh,1000)}
 }
 function start(devices){void stop();const select=el('screen-device'),previous=select.value;select.replaceChildren();for(const d of devices)select.add(new Option(d.display_name,d.id));if(devices.some(d=>d.id===previous))select.value=previous;available=devices.length>0;stoppedUI()}
 controlButton.addEventListener('click',event=>{event.stopPropagation();if(watch)void stop({fullscreen:false});else void play()});
 stage.addEventListener('click',()=>{if(watch)controls(true)});
 stage.addEventListener('keydown',event=>{if(event.target!==stage||!['Enter',' '].includes(event.key))return;event.preventDefault();if(watch)controls(true);else void play()});
 el('screen-device').addEventListener('change',()=>{void stop({fullscreen:false})});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)void stop()});
 window.addEventListener('pagehide',()=>{void stop()});
 let fullscreenEpoch=0,nativeActive=false,orientationOwned=false;
 function expanded(value){
  panel.classList.toggle('is-expanded',value);document.body.classList.toggle('screen-expanded',value);
  full.setAttribute('aria-pressed',String(value));full.setAttribute('aria-label',value?'Thu nhỏ màn hình':'Toàn màn hình');full.title=value?'Thu nhỏ màn hình':'Toàn màn hình';
 }
 function leaveFullscreen({native=true}={}){
  fullscreenEpoch++;expanded(false);
  if(orientationOwned){try{window.screen.orientation?.unlock?.()}catch{}orientationOwned=false}
  if(native&&document.fullscreenElement===panel)void document.exitFullscreen?.().catch(()=>{});
  nativeActive=false;
 }
 full.addEventListener('click',async()=>{
  if(panel.classList.contains('is-expanded')){leaveFullscreen();return}
  const own=++fullscreenEpoch;expanded(true);
  // Rotate the viewer immediately in portrait, even if fullscreen/orientation lock is unsupported.
  try{if(panel.requestFullscreen)await panel.requestFullscreen({navigationUI:'hide'})}catch{}
  if(own!==fullscreenEpoch||!panel.classList.contains('is-expanded')){
   if(document.fullscreenElement===panel)void document.exitFullscreen?.().catch(()=>{});return;
  }
  const orientation=window.screen.orientation;
  if(orientation?.lock)try{
   await orientation.lock('landscape');
   if(own===fullscreenEpoch&&panel.classList.contains('is-expanded'))orientationOwned=true;
   else orientation.unlock?.();
  }catch{}
 });
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement===panel){nativeActive=true;return}
  if(nativeActive)leaveFullscreen({native:false});
 });
 document.addEventListener('keydown',event=>{if(event.key==='Escape')leaveFullscreen()});

 return {start,stop,setVisible};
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
