import {disabledAds,normalizeAds,canRequestAds} from '../src/ads/config.mjs';
type AdsConfig={enabled:boolean;publisherId:string;slotTop:string;slotBottom:string;pages:string[];privacyReady:boolean};
type Row={config:string;updated_at:number;updated_by:string};
export async function readAdsConfig(db:D1Database){
 const row=await db.prepare('SELECT config,updated_at,updated_by FROM site_ad_settings WHERE id=1').first<Row>();
 if(!row)return {config:disabledAds() as AdsConfig,updatedAt:null,updatedBy:null};
 return {config:normalizeAds(JSON.parse(row.config)) as AdsConfig,updatedAt:row.updated_at,updatedBy:row.updated_by};
}
export async function saveAdsConfig(db:D1Database,raw:unknown,actor:string){
 const config=normalizeAds(raw) as AdsConfig;const updatedAt=Date.now();
 await db.prepare('INSERT INTO site_ad_settings(id,config,updated_at,updated_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config,updated_at=excluded.updated_at,updated_by=excluded.updated_by').bind(JSON.stringify(config),updatedAt,actor).run();
 return {config,updatedAt,updatedBy:actor};
}
export async function publicAdsConfig(req:Request,db:D1Database){
 const origin=new URL(req.url).origin;const hasSession=/(?:^|;\s*)mm_session=/.test(req.headers.get('Cookie')||'');
 const country=(req as Request & {cf?:{country?:string}}).cf?.country;
 if(!canRequestAds({origin,country,hasSession}))return disabledAds();
 try{const {config}=await readAdsConfig(db);return config.enabled?config:disabledAds();}catch{console.warn('MM_ADS_CONFIG_UNAVAILABLE');return disabledAds();}
}
export async function adsTxt(db:D1Database){
 try{const {config}=await readAdsConfig(db);if(config.publisherId)return 'google.com, '+config.publisherId.slice(3)+', DIRECT, f08c47fec0942fa0\n';}catch{console.warn('MM_ADS_TXT_UNAVAILABLE');}
 return '';
}
