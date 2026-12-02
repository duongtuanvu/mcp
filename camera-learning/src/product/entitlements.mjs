export function activePlan(expiresAt,now=Date.now()){return Number.isSafeInteger(expiresAt)&&expiresAt>now?'premium':'free'}
export function isProductAdmin(config,userId){return typeof config==='string'&&typeof userId==='string'&&/^[0-9a-f-]{36}$/.test(userId)&&config.split(',').map(s=>s.trim()).some(s=>s===userId)}
