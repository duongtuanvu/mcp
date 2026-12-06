// Explicit exact addresses only, never domains, wildcards or unverified request headers.
const EMAIL=/^[a-z0-9.!#$%&'+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
export function adminEmails(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>4096)return null;
 const emails=raw.split(',').map(s=>s.trim().toLowerCase());
 if(emails.length>20||emails.some(s=>s.length>254||!EMAIL.test(s)||s.includes('*')))return null;
 return new Set(emails);
}
export function isAccessAdmin(allowlist,identity){
 return !!allowlist&&typeof identity?.email==='string'&&allowlist.has(identity.email.toLowerCase());
}
