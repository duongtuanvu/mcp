/**
 * Stateless pose interpretation with temporal filtering. All landmarks remain on device.
 * Physical left/right use MediaPipe anatomy indices; mirroring preview does not affect mapping.
 */
export const GESTURES=Object.freeze({ANSWER_A:'ANSWER_A',ANSWER_B:'ANSWER_B',ANSWER_C:'ANSWER_C',ANSWER_D:'ANSWER_D',PUNCH:'PUNCH',OPEN_CHEST:'OPEN_CHEST'});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const visible=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility===undefined||p.visibility>.55);
export function classifyPose(points){
  if(!Array.isArray(points)||points.length<17)return {tracking:false,answer:null,punchSignal:0,open:false,quality:0};
  const [ls,rs,le,re,lw,rw]=[11,12,13,14,15,16].map(n=>points[n]);
  const used=[ls,rs,le,re,lw,rw],quality=used.filter(visible).length/6;
  if(quality<1)return {tracking:false,answer:null,punchSignal:0,open:false,quality};
  const width=Math.max(.045,dist(ls,rs));
  const raisedLeft=lw.y<ls.y-.17*width&&dist(lw,ls)>.58*width;
  const raisedRight=rw.y<rs.y-.17*width&&dist(rw,rs)>.58*width;
  const crossed=(lw.x-rw.x)*(ls.x-rs.x)<-0.03*width*width &&
    Math.abs(lw.y-ls.y)<1.25*width &&Math.abs(rw.y-rs.y)<1.25*width;
  const answer=raisedLeft&&raisedRight?'ANSWER_C':raisedLeft?'ANSWER_A':raisedRight?'ANSWER_B':crossed?'ANSWER_D':null;
  const extension=Math.max(dist(lw,ls),dist(rw,rs))/width;
  return {tracking:true,answer,punchSignal:extension,open:raisedLeft&&raisedRight,quality};
}
export function createGestureEngine(onGesture,{holdMs=550,punchCooldown=850,now=()=>performance.now()}={}){
  let candidate=null,since=0,lastEmitted=null,neutralAt=0;
  let previousExtension=0,previousTime=null,armed=false,lastPunch=-Infinity;
  let lastOpen=-Infinity;
  const push=(type,time)=>onGesture({type,time});
  return {
    update(points,phase){
      const time=now(),s=classifyPose(points);
      if(!s.tracking){candidate=null;lastEmitted=null;armed=false;previousTime=null;return s}
      if(phase==='question'){
        if(s.answer!==candidate){candidate=s.answer;since=time;if(!candidate){lastEmitted=null;neutralAt=time}}
        if(candidate&&time-since>=holdMs&&candidate!==lastEmitted){push(candidate,time);lastEmitted=candidate}
      }else if(phase==='attack'){
        candidate=null;lastEmitted=null;
        const speed=previousTime!==null&&time>previousTime?(s.punchSignal-previousExtension)/((time-previousTime)/1000):0;
        if(s.punchSignal<1.0)armed=true;
        if(armed&&s.punchSignal>1.42&&speed>1.7&&time-lastPunch>punchCooldown){
          push('PUNCH',time);lastPunch=time;armed=false;
        }
        previousExtension=s.punchSignal;previousTime=time;
      }else if(phase==='reward'){
        if(s.open){
          if(candidate!=='OPEN_CHEST'){candidate='OPEN_CHEST';since=time}
          if(time-since>=650&&time-lastOpen>1700){push('OPEN_CHEST',time);lastOpen=time}
        }else{candidate=null}
      }else{
        candidate=null;lastEmitted=null;armed=false;previousTime=null;
      }
      return s;
    },
    reset(){candidate=null;since=0;lastEmitted=null;previousExtension=0;previousTime=null;armed=false;lastOpen=-Infinity;lastPunch=-Infinity;neutralAt=0},
  };
}
