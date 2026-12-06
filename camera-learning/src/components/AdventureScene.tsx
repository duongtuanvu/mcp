import { memo, type CSSProperties } from 'react';
import type { AdventureMode } from '../types';
import { AdventureArt } from './AdventureArt';
import { MascotArt } from './MascotArt';

const ACTIONS: Record<AdventureMode,{unit:string;complete:string}> = {
  football:{unit:'bàn thắng',complete:'Chiến thắng trận đấu!'},
  market:{unit:'món hàng',complete:'Đã hoàn tất giỏ hàng!'},
  cooking:{unit:'phần bánh',complete:'Đã phục vụ đủ khách!'},
  farm:{unit:'thùng nông sản',complete:'Thu hoạch thành công!'},
  detective:{unit:'manh mối',complete:'Đã mở được kho báu!'},
  space:{unit:'mức năng lượng',complete:'Tên lửa cất cánh!'},
};
type SceneRound={kind:string;a:number;b:number};
function roundLabel(round?:SceneRound){
  if(!round)return '';
  const {kind,a,b}=round;
  switch(kind){
    case 'goal':return a+' / '+b+' điểm';
    case 'basket':return a+' / '+b+' món';
    case 'cash':return 'Khách đưa '+a.toLocaleString('vi-VN')+' đ · Giá '+b.toLocaleString('vi-VN')+' đ';
    case 'cakes':return b+' bánh · '+a+' đĩa';
    case 'plates':return a+' đĩa + '+b+' đĩa';
    case 'fruit':return a+' quả · Đã hái '+b;
    case 'crates':return a+' giỏ × '+b+' quả';
    case 'code':return [a,a+b,a+2*b,'?'].join(' · ');
    case 'fuel':return a+' / '+b+' pin';
    default:return '';
  }
}
export const AdventureScene=memo(function AdventureScene({mode,round,completed,total,retry=false,mistakes=0,avatar,suitColor,capeColor}:{mode:AdventureMode;round?:SceneRound;completed:number;total:number;retry?:boolean;mistakes?:number;avatar:number;suitColor:number;capeColor:number}){
  const action=ACTIONS[mode];
  const done=completed===total;
  const label=roundLabel(round);
  const outfit={'--buddy-suit':'#'+suitColor.toString(16).padStart(6,'0'),'--buddy-scarf':'#'+capeColor.toString(16).padStart(6,'0')} as CSSProperties;
  return <div className={'adventure-game-scene scene-'+mode}>
    <div className={'mm-scene-stage'+(done?' mm-scene-complete':'')}>
      <AdventureArt mode={mode} completed={completed} className="mm-scene-art"/>
      {completed>0&&<div key={'success-'+completed} className="mm-scene-sparkles" aria-hidden="true"/>}
      {retry&&<div key={'retry-'+mistakes} className="mm-scene-retry" aria-hidden="true">Thử lại nào!</div>}
      <div className="mm-scene-mascot" style={outfit}>
        <div key={completed} className={completed?'mm-mascot-motion':'mm-mascot-idle'}><MascotArt index={avatar}/></div>
      </div>
      <div className="mm-scene-status" role="status">{done?action.complete:completed+'/'+total+' '+action.unit}</div>
      {label&&!done&&<div className="mm-scene-prompt">{label}</div>}
      <div className="mm-scene-progress" aria-hidden="true">{Array.from({length:total},(_,i)=><span key={i} className={i<completed?'is-done':''}/>)}</div>
    </div>
  </div>;
});
