import {normalizeAds,pageForAds,slotsForPage} from './config.mjs';
import './portal-ads.css';
function eligiblePage(){
 if(!pageForAds(location.pathname)||location.search||location.hash)return false;
 if(document.querySelector('form,[data-fermat-panel],[data-practice="create"],#assessment-root,#classrooms-root'))return false;
 // Shared-origin third-party code: fail closed for browsers with app storage.
 try{return localStorage.length===0&&sessionStorage.length===0;}catch{return false;}
}
async function loadConfig(){
 const res=await fetch('/api/ads/config',{credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)});
 return res.ok?normalizeAds(await res.json()):null;
}
function makeBanner(config,slot){
 const wrap=document.createElement('aside');wrap.className='mm-ad-banner';wrap.setAttribute('aria-label','Quảng cáo');
 const label=document.createElement('p');label.className='mm-ad-caption';label.textContent='Quảng cáo';
 const ad=document.createElement('ins');ad.className='adsbygoogle';ad.style.display='block';ad.dataset.adClient=config.publisherId;ad.dataset.adSlot=slot.id;ad.dataset.adFormat='auto';ad.dataset.fullWidthResponsive='true';
 ad.setAttribute('data-tag-for-age-treatment','1');wrap.append(label,ad);return wrap;
}
let initialized=false;
async function init(){
 if(initialized||!eligiblePage()||window.top!==window.self||document.visibilityState==='hidden')return;
 initialized=true;
 const main=document.querySelector('main#main');if(!main||document.querySelector('.mm-ad-notice,.mm-ad-banner,script[src*="adsbygoogle.js"]'))return;
 let initial;try{initial=await loadConfig();}catch{return;}
 if(!initial||!slotsForPage(initial,location.pathname).length||!eligiblePage())return;
 const notice=document.createElement('aside');notice.className='mm-ad-notice';
 const text=document.createElement('p');text.textContent='Dành cho phụ huynh: cho phép quảng cáo không cá nhân hóa của Google trên trang này để hỗ trợ Monster Math miễn phí. Google có thể sử dụng cookie. Học miễn phí dù không đồng ý.';
 const accept=document.createElement('button');accept.type='button';accept.className='mm-ad-choice';accept.textContent='Phụ huynh đồng ý';
 const reject=document.createElement('button');reject.type='button';reject.className='mm-ad-choice secondary';reject.textContent='Không, tiếp tục học';
 const info=document.createElement('a');info.href='/bao-mat/';info.textContent='Quyền riêng tư';
 const choices=document.createElement('div');choices.className='mm-ad-choices';choices.append(accept,reject,info);notice.append(text,choices);main.append(notice);
 reject.addEventListener('click',()=>notice.remove(),{once:true});
 accept.addEventListener('click',async()=>{
  accept.disabled=true;const banners=[];
  try{
   if(!eligiblePage()||!notice.isConnected)return;
   const config=await loadConfig();if(!config||!eligiblePage()||!notice.isConnected)return;
   const slots=slotsForPage(config,location.pathname);if(!slots.length)return;
   const queue=window.adsbygoogle=window.adsbygoogle||[];queue.requestNonPersonalizedAds=1;
   for(const slot of slots){const node=makeBanner(config,slot);banners.push(node);if(slot.position==='top'&&main.firstElementChild)main.firstElementChild.after(node);else main.append(node);}
   const script=document.createElement('script');script.async=true;script.crossOrigin='anonymous';script.referrerPolicy='origin';
   script.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(config.publisherId);
   script.addEventListener('error',()=>banners.forEach(n=>n.remove()),{once:true});document.head.append(script);
   for(const node of banners){try{queue.push({});}catch{node.remove();}}
  }catch{banners.forEach(n=>n.remove());console.warn('MM_ADS_INIT_FAILED');}finally{notice.remove();}
 },{once:true});
}
export function startPortalAds(){
 if(!eligiblePage())return;
 const schedule=()=>{'requestIdleCallback' in window?window.requestIdleCallback(()=>void init(),{timeout:1800}):setTimeout(()=>void init(),200);};
 if(document.readyState==='complete')schedule();else window.addEventListener('load',schedule,{once:true});
}
