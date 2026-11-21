/**
 * Finger counting for a SINGLE visible hand. Thumb is intentionally ignored:
 * index, middle, ring, pinky correspond to answers A, B, C, D (1–4).
 * No user video, landmarks or finger positions leave the device.
 */
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const coords=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
export const FINGER_ANSWER=Object.freeze([null,'ANSWER_A','ANSWER_B','ANSWER_C','ANSWER_D']);

export function classifyHand(landmarks){
  if(!Array.isArray(landmarks)||landmarks.length<21||![0,5,6,8,9,10,12,13,14,16,17,18,20].every(i=>coords(landmarks[i]))){
    return {tracking:false,count:0,answer:null,extended:[false,false,false,false]};
  }
  const wrist=landmarks[0],palmScale=Math.max(.01,distance(wrist,landmarks[9]));
  const joints=[[5,6,8],[9,10,12],[13,14,16],[17,18,20]];
  const extended=joints.map(([m,p,t])=>{
    const base=landmarks[m],mid=landmarks[p],tip=landmarks[t];
    const aX=base.x-mid.x,aY=base.y-mid.y,bX=tip.x-mid.x,bY=tip.y-mid.y;
    const lenA=Math.hypot(aX,aY),lenB=Math.hypot(bX,bY);
    if(lenA<.005||lenB<.005)return false;
    const cosine=(aX*bX+aY*bY)/(lenA*lenB);
    return cosine<-.65 &&
      distance(wrist,tip)>distance(wrist,mid)+palmScale*.16 &&
      distance(base,tip)>distance(base,mid)*1.12;
  });
  const count=extended.filter(Boolean).length;
  return {tracking:true,count,answer:FINGER_ANSWER[count],extended};
}

/** Debounce and require a release / neutral fist between consecutive selections. */
export function createHandGestureEngine(onGesture,{holdMs=550,cooldownMs=850,now=()=>performance.now()}={}){
  let candidate=null,candidateAt=0,locked=false,lastFired=-Infinity,missingAt=null;
  return {
    update(points,phase){
      const time=now(),info=classifyHand(points);
      if(phase!=='question'){candidate=null;locked=false;missingAt=null;return info}
      if(!info.tracking){
        if(missingAt===null)missingAt=time;
        if(time-missingAt>300){candidate=null;locked=false}
        return info;
      }
      missingAt=null;
      if(!info.answer){candidate=null;locked=false;return info}
      if(info.answer!==candidate){candidate=info.answer;candidateAt=time}
      if(!locked&&time-candidateAt>=holdMs&&time-lastFired>=cooldownMs){
        locked=true;lastFired=time;onGesture({type:info.answer,time,fingerCount:info.count});
      }
      return info;
    },
    reset(){candidate=null;locked=false;missingAt=null;lastFired=-Infinity;candidateAt=0}
  };
}
