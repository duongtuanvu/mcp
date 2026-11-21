import type {ParentUser,Profile,Progress} from './types';
export async function api<T>(path:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch('/api/'+path,{method,credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 let result:Record<string,any>={};
 try{result=await response.json()}catch{}
 if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Kết nối thất bại ('+response.status+')');
 return result as T;
}
export const account={
 me:()=>api<{user:ParentUser}>('me'),
 login:(email:string,password:string)=>api<{user:ParentUser}>('auth/login','POST',{email,password}),
 register:(email:string,password:string)=>api<{user:ParentUser;recoveryCode:string}>('auth/register','POST',{email,password}),
 recover:(email:string,recoveryCode:string,newPassword:string)=>api<{ok:boolean;recoveryCode:string}>('auth/recover','POST',{email,recoveryCode,newPassword}),
 logout:()=>api<{ok:boolean}>('auth/logout','POST',{}),
 changePassword:(currentPassword:string,newPassword:string)=>api<{ok:boolean}>('auth/change-password','POST',{currentPassword,newPassword}),
 profiles:()=>api<{profiles:Profile[]}>('profiles'),
 addProfile:(fields:Omit<Profile,'id'|'created_at'>)=>api<{profile:Profile}>('profiles','POST',fields),
 updateProfile:(id:string,fields:Omit<Profile,'id'|'created_at'>)=>api<{profile:Profile}>('profiles/'+id,'PUT',fields),
 removeProfile:(id:string)=>api<{ok:boolean}>('profiles/'+id,'DELETE',{}),
 progress:(profileId:string)=>api<Progress>('progress?profileId='+encodeURIComponent(profileId)),
 saveResult:(d:{profileId:string;playId:string;correct:number;asked:number;mistakes:number;coins:number;durationMs:number})=>api<{ok:boolean}>('results','POST',d),
};
