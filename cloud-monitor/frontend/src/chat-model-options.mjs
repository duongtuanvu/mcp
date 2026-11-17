// Flatten user-selectable models across enabled providers.
// Pi Runtime and actual SDK routing remain server-owned.
export function selectableChatModels(catalog) {
 const providers=new Map((Array.isArray(catalog?.providers)?catalog.providers:[])
  .filter(p=>p?.enabled&&typeof p.id==='string')
  .map(p=>[p.id,p.label||p.id]));
 return (Array.isArray(catalog?.models)?catalog.models:[])
  .filter(model=>model?.enabled&&providers.has(model.provider)
   &&(model.provider!=='google'||catalog?.piEnabled===true))
  .map(model=>({...model,providerLabel:providers.get(model.provider)}));
}
