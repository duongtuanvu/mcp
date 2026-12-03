import {useState} from 'react';
import type {Profile} from '../types';
import {SUBJECTS} from '../game/rules.mjs';
import {availableTopics,selectedTopics,focusLabel} from '../game/focus.mjs';
import {useProgressionStore} from '../progression/progressionStore';
import {Button,Card} from '../ui';
type Topic={id:string;name:string;semester:number|null};
export function FocusSettings({profile}:{profile:Profile}){
 const data=useProgressionStore(s=>s.data),owner=useProgressionStore(s=>s.profileId),save=useProgressionStore(s=>s.setFocusTopics);
 const [subject,setSubject]=useState(profile.subject),[semester,setSemester]=useState(0),[message,setMessage]=useState('');
 const list=availableTopics(profile.grade,subject) as Topic[],chosen=selectedTopics(data,profile.grade,subject) as string[];
 const visible=list.filter(t=>!semester||t.semester===semester||t.semester===null);
 const change=(ids:string[])=>setMessage(save(profile.id,profile.grade,subject,ids)?'Đã lưu trên thiết bị; đồng bộ theo hồ sơ.':'FOCUS_SAVE_REJECTED: Không lưu được lựa chọn.');
 if(owner!==profile.id)return null;
 return <Card as="section" className="report-panel" aria-labelledby="report-focus-title">
  <h2 id="report-focus-title">Bài con đang học trên lớp</h2>
  <p className="report-sub">Chọn 1–3 chủ đề mỗi môn. Đấu trường ưu tiên khoảng 70% bài đang học, 30% ôn câu sai và chủ đề còn yếu.</p>
  <div className="focus-fields">
   <label className="ui-field"><span className="ui-field-label">Môn học</span><select className="ui-input" value={subject} onChange={e=>{setSubject(Number(e.target.value));setSemester(0);setMessage('');}}>{SUBJECTS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   {subject!==3&&<label className="ui-field"><span className="ui-field-label">Học kỳ</span><select className="ui-input" value={semester} onChange={e=>setSemester(Number(e.target.value))}><option value={0}>Cả năm</option><option value={1}>Học kỳ 1</option><option value={2}>Học kỳ 2</option></select></label>}
  </div>
  {subject===3&&<p className="report-sub">Tiếng Việt đang dùng bank v3; chọn dạng bài hiện có, chưa phân theo từng bài SGK.</p>}
  <p><strong>Hôm nay luyện: </strong>{focusLabel(data,profile.grade,subject)} ({chosen.length}/3)</p>
  <Button variant="secondary" onClick={()=>change([])}>Ôn tổng hợp</Button>
  <fieldset className="focus-topic-list"><legend>Chọn chủ đề</legend>{visible.map(t=><label className="focus-topic-row" key={t.id}><input type="checkbox" checked={chosen.includes(t.id)} disabled={!chosen.includes(t.id)&&chosen.length>=3} onChange={()=>change(chosen.includes(t.id)?chosen.filter(id=>id!==t.id):[...chosen,t.id])}/><span>{t.name}{t.semester?<small> · HK{t.semester}</small>:null}</span></label>)}</fieldset>
  <p className="report-sub" role="status">{message}</p>
  <details><summary>Đúng ngay lần đầu theo từng chủ đề ({list.length})</summary><p className="report-sub">Không tính lại khi bé sửa đáp án.</p>
   <ul className="topic-list">{visible.map(t=>{const stat=data.learningStats['s'+subject+':'+t.id];return <li key={t.id}><span>{t.name}</span><strong>{stat?.total?Math.round(100*stat.correct/stat.total)+'% ('+stat.correct+'/'+stat.total+')':'Chưa học'}</strong></li>;})}</ul>
  </details>
 </Card>;
}
