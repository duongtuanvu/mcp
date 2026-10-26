// The existing provisioning registry is a trust source only. No writable D1 API escapes.
export function readonlyRegistry(binding){
 return {prepare(sql){
  if(typeof sql!=='string'||!/^SELECT\s/i.test(sql.trim())||sql.includes(';'))throw Error('Provisioning registry is read-only');
  const statement=binding.prepare(sql);
  return {bind(...values){
   const bound=statement.bind(...values);
   return {first:(...args)=>bound.first(...args),all:(...args)=>bound.all(...args)};
  }};
 }};
}
