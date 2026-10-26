"use strict";
(()=>{
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const toastEl=$("#toast"),csrf=$('meta[name="dashboard-key"]').content;
  let toastTimer;
  function toast(msg,error=false){
    toastEl.textContent=msg;toastEl.style.background=error?"#a33745":"#1f2b40";
    toastEl.classList.add("visible");clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>toastEl.classList.remove("visible"),3000);
  }
  function selectTab(tab){
    $$(".guide-tab").forEach(el=>{
      const active=el.dataset.tab===tab;
      el.classList.toggle("active",active);el.setAttribute("aria-selected",String(active));el.tabIndex=active?0:-1;
    });
    $$(".tab-panel").forEach(el=>el.hidden=el.id!=="panel-"+tab);
    $(".guide-scroll").scrollTop=0;
  }
  $$(".guide-tab").forEach(btn=>{
    btn.addEventListener("click",()=>selectTab(btn.dataset.tab));
    btn.addEventListener("keydown",ev=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(ev.key))return;
      ev.preventDefault();
      const tabs=$$(".guide-tab"),at=tabs.indexOf(btn);
      const next=ev.key==="Home"?0:ev.key==="End"?tabs.length-1:(at+(ev.key==="ArrowRight"?1:tabs.length-1))%tabs.length;
      selectTab(tabs[next].dataset.tab);tabs[next].focus();
    });
  });
  async function copy(value){
    if(!value){toast("Chưa có thông tin để sao chép",true);return;}
    try{await navigator.clipboard.writeText(value);toast("Đã sao chép");}
    catch{toast("Không thể tự sao chép, hãy chọn nội dung và copy.",true);}
  }
  $$("[data-copy]").forEach(btn=>btn.addEventListener("click",()=>{
    const input=document.getElementById(btn.dataset.copy);
    if(input.id==="oauth-password"&&!input.value){toast("Nhấn Hiện để tải passphrase trước",true);return;}
    copy(input.value);
  }));
  $("#reveal").addEventListener("click",async()=>{
    const input=$("#oauth-password"),btn=$("#reveal");
    if(input.type==="text"){input.type="password";input.value="";btn.textContent="Hiện";return;}
    btn.disabled=true;
    try{
      const res=await fetch("/api/reveal",{method:"POST",headers:{"x-dashboard-key":csrf}});
      const data=await res.json();
      if(!res.ok)throw Error(data.error||"Không tải được passphrase");
      input.value=data.passphrase;input.type="text";btn.textContent="Ẩn";
    }catch(e){toast(e.message,true);}finally{btn.disabled=false;}
  });
  $("#copy-cursor").addEventListener("click",()=>copy($("#cursor-config").textContent));
  (async()=>{
    try{
      const res=await fetch("/api/config",{cache:"no-store"});
      if(!res.ok)throw Error("Không tải được thông tin kết nối");
      const data=await res.json();
      $("#mcp-url").value=data.mcpUrl||"";
      $("#oauth-status").textContent=data.oauth?"OAuth đã bật":"OAuth chưa bật";
      $("#cursor-config").textContent=JSON.stringify({mcpServers:{"mcp-v2":{url:data.mcpUrl||"https://YOUR-PC-DOMAIN/mcp"}}},null,2);
    }catch(e){toast(e.message,true);$("#oauth-status").textContent="Không xác định";}
  })();
})();