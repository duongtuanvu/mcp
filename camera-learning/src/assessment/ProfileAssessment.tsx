import type { Profile } from '../types';
import { useProgressionStore } from '../progression/progressionStore';
import { AssessmentPanel, AssessmentSummary, levelName } from './AssessmentPanel';
import { SUBJECTS } from '../game/rules.mjs';

export function ProfileAssessment({profile}:{profile:Profile}){
 const id=useProgressionStore(s=>s.profileId);
 const history=useProgressionStore(s=>s.data.assessments);
 const save=useProgressionStore(s=>s.saveAssessment);
 const remove=useProgressionStore(s=>s.removeAssessment);
 if(id!==profile.id)return null;
 return <div className="assessment-profile">
  <AssessmentPanel fixedGrade initial={{grade:profile.grade,subject:profile.subject,level:profile.difficulty}} onSave={record=>save(profile.id,record)} />
  <section className="assessment-history"><h3>Lịch sử đánh giá của bé</h3>
   <p className="assessment-note">Tối đa 8 bản tổng hợp gần nhất. Chỉ so sánh các lần có cùng lớp, môn, độ khó và phiên bản ngân hàng; câu hỏi ngẫu nhiên nên kết quả có thể dao động.</p>
   {!history.length&&<p>Chưa lưu lần đánh giá nào.</p>}
   {history.map(record=><details key={record.id}><summary>{new Date(record.createdAt).toLocaleString('vi-VN')} · Lớp {record.grade} · {SUBJECTS.find((s:{id:number})=>s.id===record.subject)?.name} · {levelName(record.level)} · {record.correct}/{record.total}</summary>
    <AssessmentSummary record={record}/>
    <button type="button" className="assessment-button secondary" onClick={()=>{if(window.confirm('Xóa lần đánh giá này khỏi hồ sơ?'))remove(profile.id,record.id);}}>Xóa kết quả này</button>
   </details>)}
  </section>
 </div>;
}
