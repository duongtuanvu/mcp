import { bankVersionForSubject, bankUrl, validateBank } from '../src/game/rules.mjs';
import { createWorksheet } from '../src/practice-core.mjs';
import {accessibleQuestionText} from '../src/game/question-content.mjs';
type Env={DB:D1Database;ASSETS:Fetcher};
type Ctx={readBody:(r:Request,limit?:number)=>Promise<Record<string,unknown>>;json:(v:unknown,status?:number)=>Response;fail:(status:number,message:string)=>never;rateLimit:(purpose:string,max:number,ms:number)=>Promise<void>};
type ClassRow={id:string;title:string;grade:number};
type Member={id:string;classroom_id:string};
type Question={text:string;context?:string;visual?:unknown;options:string[];correct:number};
type Assignment={id:string;classroom_id:string;title:string;total:number;due_at:number;questions:string};
const uid=()=>crypto.randomUUID();
const ID='([0-9a-f-]{36})';
const invite=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
async function hash(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
export async function classroomApi(req:Request,env:Env,userId:string,ctx:Ctx):Promise<Response>{
 const {DB}=env,{json,fail,readBody,rateLimit}=ctx;
 const url=new URL(req.url),path=url.pathname,method=req.method;
 const match=(pattern:string)=>path.match(new RegExp('^/api/classrooms'+pattern+'$'));
 const own=async(id:string)=>{
  const row=await DB.prepare('SELECT id,title,grade FROM classrooms WHERE id=? AND owner_id=?').bind(id,userId).first<ClassRow>();
  if(!row)return fail(404,'Không tìm thấy lớp học');return row;
 };
 const profile=async(id:unknown)=>{
  if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return fail(400,'Hồ sơ không hợp lệ');
  const row=await DB.prepare('SELECT id,grade FROM profiles WHERE id=? AND user_id=?').bind(id,userId).first<{id:string;grade:number}>();
  if(!row)return fail(404,'Không tìm thấy hồ sơ');return row;
 };
 const membership=async(classId:string,profileId:unknown)=>{
  const p=await profile(profileId);
  const row=await DB.prepare('SELECT id,classroom_id FROM classroom_members WHERE classroom_id=? AND profile_id=?').bind(classId,p.id).first<Member>();
  if(!row)return fail(404,'Chưa tham gia lớp');return row;
 };
 const assignment=async(classId:string,id:string)=>{
  const a=await DB.prepare('SELECT id,classroom_id,title,total,due_at,questions FROM classroom_assignments WHERE classroom_id=? AND id=?').bind(classId,id).first<Assignment>();
  if(!a)return fail(404,'Không tìm thấy bài giao');return a;
 };
 const label=(value:unknown,max:number)=>{
  const s=typeof value==='string'?value.trim():'';
  if(!s||s.length>max||/[\u0000-\u001f\u007f]/.test(s))return fail(400,'Tên không hợp lệ');return s;
 };
 if(path==='/api/classrooms'&&method==='GET'){
  const owned=await DB.prepare('SELECT id,title,grade,created_at FROM classrooms WHERE owner_id=? ORDER BY created_at DESC LIMIT 10').bind(userId).all();
  const joined=await DB.prepare('SELECT c.id,c.title,c.grade,m.id AS member_id,m.profile_id,m.alias FROM classroom_members m JOIN profiles p ON p.id=m.profile_id JOIN classrooms c ON c.id=m.classroom_id WHERE p.user_id=? ORDER BY m.joined_at DESC').bind(userId).all();
  return json({owned:owned.results,joined:joined.results});
 }
 if(path==='/api/classrooms'&&method==='POST'){
  const d=await readBody(req),title=label(d.title,80),grade=d.grade;
  if(d.consent!==true||typeof grade!=='number'||!Number.isInteger(grade)||grade<1||grade>5)return fail(400,'Chọn lớp và xác nhận trách nhiệm quản lý');
  const id=uid(),code=invite();
  const r=await DB.prepare('INSERT INTO classrooms(id,owner_id,title,grade,invite_hash,created_at) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM classrooms WHERE owner_id=?)<10').bind(id,userId,title,grade,await hash(code),Date.now(),userId).run();
  if(!r.meta.changes)return fail(409,'Tối đa 10 lớp');
  return json({id,inviteCode:code},201);
 }
 if(path==='/api/classrooms/join'&&method==='POST'){
  await rateLimit('classroom-join',20,3600000);
  const d=await readBody(req),p=await profile(d.profileId),alias=label(d.alias,32);
  if(d.consent!==true||typeof d.code!=='string'||!/^[a-fA-F0-9]{32}$/.test(d.code.trim()))return fail(400,'Mã mời hoặc xác nhận chia sẻ không hợp lệ');
  const digest=await hash(d.code.trim().toLowerCase());
  const c=await DB.prepare('SELECT id,grade FROM classrooms WHERE invite_hash=?').bind(digest).first<{id:string;grade:number}>();
  if(!c)return fail(404,'Mã mời không còn hiệu lực');
  if(c.grade!==p.grade)return fail(400,'Khối lớp của hồ sơ không khớp');
  const existing=await DB.prepare('SELECT id FROM classroom_members WHERE classroom_id=? AND profile_id=?').bind(c.id,p.id).first();
  if(existing)return json({id:c.id,alreadyJoined:true});
  const r=await DB.prepare('INSERT OR IGNORE INTO classroom_members(id,classroom_id,profile_id,alias,joined_at) SELECT ?,c.id,?,?,? FROM classrooms c WHERE c.id=? AND c.invite_hash=? AND (SELECT COUNT(*) FROM classroom_members WHERE classroom_id=c.id)<60 AND (SELECT COUNT(*) FROM classroom_members WHERE profile_id=?)<10').bind(uid(),p.id,alias,Date.now(),c.id,digest,p.id).run();
  if(!r.meta.changes)return fail(409,'Lớp đầy, mã mời đã đổi hoặc hồ sơ đã tham gia tối đa 10 lớp');
  return json({id:c.id},201);
 }
 let m=match('/'+ID);
 if(m&&method==='GET'){
  const c=await own(m[1]);
  const [members,assignments]=await DB.batch([
   DB.prepare('SELECT id,alias,joined_at FROM classroom_members WHERE classroom_id=? ORDER BY joined_at').bind(c.id),
   DB.prepare('SELECT id,title,subject,level,total,due_at,created_at FROM classroom_assignments WHERE classroom_id=? ORDER BY created_at DESC').bind(c.id)
  ]);
  return json({classroom:c,members:members.results,assignments:assignments.results});
 }
 if(m&&method==='DELETE'){const c=await own(m[1]);await DB.prepare('DELETE FROM classrooms WHERE id=? AND owner_id=?').bind(c.id,userId).run();return json({ok:true});}
 m=match('/'+ID+'/invite');
 if(m&&method==='POST'){
  const c=await own(m[1]),d=await readBody(req);
  if(d.disable===true){await DB.prepare('UPDATE classrooms SET invite_hash=NULL WHERE id=? AND owner_id=?').bind(c.id,userId).run();return json({ok:true});}
  const code=invite();await DB.prepare('UPDATE classrooms SET invite_hash=? WHERE id=? AND owner_id=?').bind(await hash(code),c.id,userId).run();return json({inviteCode:code});
 }
 m=match('/'+ID+'/members/'+ID);
 if(m&&method==='DELETE'){const c=await own(m[1]);await DB.prepare('DELETE FROM classroom_members WHERE classroom_id=? AND id=?').bind(c.id,m[2]).run();return json({ok:true});}
 m=match('/'+ID+'/leave');
 if(m&&method==='POST'){const d=await readBody(req),member=await membership(m[1],d.profileId);await DB.prepare('DELETE FROM classroom_members WHERE classroom_id=? AND id=?').bind(m[1],member.id).run();return json({ok:true});}
 m=match('/'+ID+'/assignments');
 if(m&&method==='POST'){
  const c=await own(m[1]),d=await readBody(req),title=label(d.title,80);
  const subject=d.subject,level=d.level,count=d.count,due=d.dueAt,t=Date.now();
  if(typeof subject!=='number'||!Number.isInteger(subject)||subject<0||subject>3||typeof level!=='string'||!['medium','hard','very-hard'].includes(level)||typeof count!=='number'||![5,10,15,20,30].includes(count)||typeof due!=='number'||!Number.isSafeInteger(due)||due<=t||due>t+90*86400000)return fail(400,'Môn, mức độ, số câu hoặc hạn nộp không hợp lệ');
  const limit=await DB.prepare('SELECT COUNT(*) n FROM classroom_assignments WHERE classroom_id=?').bind(c.id).first<{n:number}>();
  if((limit?.n||0)>=30)return fail(409,'Tối đa 30 bài giao mỗi lớp');
  const response=await env.ASSETS.fetch(new Request(new URL(bankUrl(c.grade,level,subject),req.url)));
  if(!response.ok)return fail(503,'Chưa tải được ngân hàng câu hỏi');
  const bank=await response.json() as {version:number};
  if(bank.version!==bankVersionForSubject(subject))return fail(503,'Phiên bản ngân hàng chưa khớp');
  const questions:Question[]=createWorksheet(validateBank(bank,c.grade,level,subject),{count}).map(q=>({text:accessibleQuestionText(q),context:q.context,visual:q.visual,options:q.options,correct:q.correct}));
  const id=uid(),raw=JSON.stringify(questions);
  if(raw.length>240000)return fail(400,'BANK_ASSIGNMENT_SIZE: Bài giao quá dài. Hãy giảm số câu.');
  const inserted=await DB.prepare('INSERT INTO classroom_assignments(id,classroom_id,title,subject,level,bank_version,questions,total,due_at,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM classroom_assignments WHERE classroom_id=?)<30').bind(id,c.id,title,subject,level,bankVersionForSubject(subject),raw,count,due,t,c.id).run();
  if(!inserted.meta.changes)return fail(409,'Tối đa 30 bài giao mỗi lớp');
  return json({id},201);
 }
 m=match('/'+ID+'/assignments/'+ID);
 if(m&&method==='DELETE'){const c=await own(m[1]);await DB.prepare('DELETE FROM classroom_assignments WHERE classroom_id=? AND id=?').bind(c.id,m[2]).run();return json({ok:true});}
 m=match('/'+ID+'/assignments/'+ID+'/report');
 if(m&&method==='GET'){
  const c=await own(m[1]),a=await assignment(c.id,m[2]);
  const {results}=await DB.prepare('SELECT m.id AS member_id,m.alias,s.correct,s.total,s.submitted_at FROM classroom_members m LEFT JOIN classroom_submissions s ON s.member_id=m.id AND s.assignment_id=? WHERE m.classroom_id=? ORDER BY s.correct DESC,m.joined_at ASC').bind(a.id,c.id).all();
  return json({title:a.title,total:a.total,dueAt:a.due_at,rows:results});
 }
 m=match('/'+ID+'/work');
 if(m&&method==='GET'){
  const member=await membership(m[1],url.searchParams.get('profileId'));
  const {results}=await DB.prepare('SELECT a.id,a.title,a.subject,a.level,a.total,a.due_at,s.correct,s.submitted_at FROM classroom_assignments a LEFT JOIN classroom_submissions s ON s.assignment_id=a.id AND s.member_id=? WHERE a.classroom_id=? ORDER BY a.created_at DESC').bind(member.id,member.classroom_id).all();
  return json({assignments:results});
 }
 m=match('/'+ID+'/work/'+ID);
 if(m&&(method==='GET'||method==='POST')){
  const d=method==='POST'?await readBody(req):null;
  const member=await membership(m[1],d?d.profileId:url.searchParams.get('profileId')),a=await assignment(m[1],m[2]);
  const previous=await DB.prepare('SELECT correct,total,submitted_at FROM classroom_submissions WHERE assignment_id=? AND member_id=?').bind(a.id,member.id).first();
  if(previous)return json({submission:previous});
  if(Date.now()>=a.due_at)return fail(409,'Bài giao đã hết hạn');
  const questions=JSON.parse(a.questions) as Question[];
  if(!Array.isArray(questions)||questions.length!==a.total)return fail(503,'Bài giao không hợp lệ');
  if(method==='GET')return json({title:a.title,dueAt:a.due_at,questions:questions.map(q=>({text:q.text,context:q.context,visual:q.visual,options:q.options}))});
  const answers=d?.answers;
  if(!Array.isArray(answers)||answers.length!==a.total||answers.some(n=>!Number.isInteger(n)||n<0||n>3))return fail(400,'Cần trả lời đủ tất cả câu hỏi');
  const correct=questions.reduce((n,q,i)=>n+(q.correct===answers[i]?1:0),0);
  const t=Date.now();if(t>=a.due_at)return fail(409,'Bài giao đã hết hạn');
  await DB.prepare('INSERT OR IGNORE INTO classroom_submissions(classroom_id,assignment_id,member_id,correct,total,submitted_at) VALUES(?,?,?,?,?,?)').bind(a.classroom_id,a.id,member.id,correct,a.total,t).run();
  const saved=await DB.prepare('SELECT correct,total,submitted_at FROM classroom_submissions WHERE assignment_id=? AND member_id=?').bind(a.id,member.id).first();
  if(!saved)return fail(409,'Bài giao không còn khả dụng');
  return json({submission:saved});
 }
 return fail(404,'Không tìm thấy API lớp học');
}
