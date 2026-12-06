export const AD_PAGES=Object.freeze({"home":"Trang chủ","library":"Kho bài tập","exams":"Danh mục kỳ thi","calendar":"Lịch thi","info":"Giới thiệu và hướng dẫn"});
export const AD_MAX_SLOTS=2;
export const disabledAds=()=>({enabled:false,publisherId:'',slotTop:'',slotBottom:'',pages:[],privacyReady:false});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function normalizeAds(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('MM_ADS_INVALID_CONFIG');
 if(Object.keys(raw).some(k=>!own(disabledAds(),k)))throw Error('MM_ADS_UNKNOWN_FIELD');
 const {enabled,publisherId,slotTop,slotBottom,pages,privacyReady}=raw;
 if(typeof enabled!=='boolean'||typeof privacyReady!=='boolean')throw Error('MM_ADS_INVALID_FLAG');
 if(typeof publisherId!=='string'||(publisherId!==''&&!/^ca-pub-[0-9]{16}$/.test(publisherId)))throw Error('MM_ADS_INVALID_PUBLISHER');
 for(const id of [slotTop,slotBottom])if(typeof id!=='string'||(id!==''&&!/^[0-9]{10}$/.test(id)))throw Error('MM_ADS_INVALID_SLOT');
 if(slotTop&&slotTop===slotBottom)throw Error('MM_ADS_DUPLICATE_SLOT');
 if(!Array.isArray(pages)||pages.length>Object.keys(AD_PAGES).length||pages.some(p=>typeof p!=='string'||!own(AD_PAGES,p))||new Set(pages).size!==pages.length)throw Error('MM_ADS_INVALID_PAGE');
 if(enabled&&(!publisherId||(!slotTop&&!slotBottom)||!pages.length||!privacyReady))throw Error('MM_ADS_NOT_READY');
 return {enabled,publisherId,slotTop,slotBottom,pages:[...pages],privacyReady};
}
export function pageForAds(path){
 if(path==='/')return 'home';
 if(/^\/kho-bai-tap\/(?:lop-[1-5]\/)?$/.test(path))return 'library';
 if(path==='/tra-cuu-diem-thi/')return 'exams';
 if(path==='/lich-thi/')return 'calendar';
 if(['/gioi-thieu/','/huong-dan/','/goi-hoc/'].includes(path))return 'info';
 return null;
}
export function canRequestAds({origin,country,hasSession}){return origin==='https://hoc.linhsumi.io.vn'&&country==='VN'&&!hasSession;}
export function slotsForPage(config,path){
 const page=pageForAds(path);if(!config.enabled||!config.privacyReady||!page||!config.pages.includes(page))return [];
 const slots=[];if(config.slotTop)slots.push({position:'top',id:config.slotTop});if(config.slotBottom)slots.push({position:'bottom',id:config.slotBottom});
 return slots.slice(0,AD_MAX_SLOTS);
}
