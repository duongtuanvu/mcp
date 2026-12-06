import { shuffleOptions, chooseQuestions, answerCoins } from '../rules.mjs';
import { isAdventureMode } from './adventureCatalog.mjs';
export const ADVENTURE_ROUNDS = 5;
const pick = (rand,min,max)=>min+Math.floor(rand()*(max-min+1));
function numeric(text,answer,unit,topic,explanation,rand,scene){
  const values = [answer];
  for (const n of [answer+1,answer-1,answer+2,answer-2,answer+3]) {
    if(n>=0&&!values.includes(n)) values.push(n);
    if(values.length===4)break;
  }
  return {...shuffleOptions({subject:0,text,options:values.map(n=>n.toLocaleString('vi-VN')+unit),correct:0,topic,explanation},rand),scene};
}
export function generateAdventureRounds(mode,grade=3,level='medium',rand=Math.random,focus=[]){
  if(!isAdventureMode(mode))throw Error('ADVENTURE_MODE_INVALID');
  const g=Math.max(1,Math.min(5,Number(grade)||1));
  const hard=level==='very-hard'?2:level==='hard'?1:0;
  const create=(i)=>{
    const a=pick(rand,2,g===1?5:5+g+hard), b=pick(rand,1,g===1?4:4+g+hard);
    switch(mode){
      case 'football':{
        const target=a+b;
        return numeric('Đội đã có '+a+' điểm. Chọn khung thành ghi đủ '+target+' điểm!',b,' điểm','arithmetic',a+' + '+b+' = '+target,rand,{kind:'goal',a,b:target});
      }
      case 'market':{
        // Grade 1 uses quantities rather than multi-digit money.
        if(g===1)return numeric('Giỏ cần '+(a+b)+' món, đã có '+a+' món. Lấy thêm bao nhiêu?',b,' món','arithmetic',a+' + '+b+' = '+(a+b),rand,{kind:'basket',a,b:a+b});
        const price=a*1000, cash=(a+b)*1000;
        // Use distractors in whole thousand-dong increments, not 1-dong differences.
        return numeric('Khách đưa '+cash.toLocaleString('vi-VN')+' đ, hàng giá '+price.toLocaleString('vi-VN')+' đ. Trả lại bao nhiêu nghìn đồng?',b,' nghìn đ','arithmetic',cash.toLocaleString('vi-VN')+' − '+price.toLocaleString('vi-VN')+' = '+(b*1000).toLocaleString('vi-VN')+' đ',rand,{kind:'cash',a:cash,b:price});
      }
      case 'cooking':{
        if(g<=2)return numeric('Bàn có '+a+' đĩa, bếp mang thêm '+b+' đĩa. Chọn khay đủ số đĩa!',a+b,' đĩa','arithmetic',a+' + '+b+' = '+(a+b),rand,{kind:'plates',a,b});
        return numeric('Chia đều '+(a*b)+' chiếc bánh vào '+a+' đĩa. Mỗi đĩa có mấy bánh?',b,' bánh','arithmetic',(a*b)+' : '+a+' = '+b,rand,{kind:'cakes',a,b:a*b});
      }
      case 'farm':{
        if(g<=2)return numeric('Vườn có '+(a+b)+' quả, đã hái '+a+' quả. Hái nốt bao nhiêu?',b,' quả','arithmetic',(a+b)+' − '+a+' = '+b,rand,{kind:'fruit',a:a+b,b:a});
        return numeric('Có '+a+' giỏ, mỗi giỏ '+b+' quả. Chọn xe chở đủ tất cả!',a*b,' quả','arithmetic',a+' × '+b+' = '+(a*b),rand,{kind:'crates',a,b});
      }
      case 'detective':{
        const start=pick(rand,1,g===1?4:10), step=g===1?1:pick(rand,2,g+hard+1);
        return numeric('Mật mã: '+[start,start+step,start+2*step].join(' · ')+' · ?. Chọn chìa khóa đúng!',start+3*step,'','logic','Mỗi số tăng '+step+' đơn vị.',rand,{kind:'code',a:start,b:step});
      }
      case 'space':{
        const target=a+b;
        return numeric('Tàu có '+a+' pin, cần đủ '+target+' pin để cất cánh. Nạp thêm bao nhiêu?',b,' pin','arithmetic',target+' − '+a+' = '+b,rand,{kind:'fuel',a,b:target});
      }
      default:throw Error('ADVENTURE_MODE_INVALID');
    }
  };
  const focused=chooseQuestions(focus.filter(q=>q.subject===0&&!q.visual),ADVENTURE_ROUNDS,rand,{mentalOnly:true}).map(q=>shuffleOptions(q,rand));
  return Array.from({length:ADVENTURE_ROUNDS},(_,i)=>{
    const task=create(i), q=focused[i];
    return q?{...task,...q,scene:{kind:'focus',a:0,b:0}}:task;
  });
}
export function initialAdventureState(){
  return {index:0,correct:0,mistakes:0,misses:0,coins:0,moves:0,eliminated:[],advanceLocked:false,feedback:'',tone:'good'};
}

/**
 * Release after the answered question's feedback and animation have been displayed.
 * Clearing feedback atomically prevents it appearing beneath the next question.
 */
export function releaseAdventureAdvance(state){
  if(!state.advanceLocked)return state;
  return {...state,advanceLocked:false,feedback:'',tone:'good'};
}

export function answerAdventure(state,rounds,index,bodyMove=false){
  const q=rounds[state.index];
  if(state.advanceLocked||!q||!Number.isInteger(index)||index<0||index>=q.options.length||state.eliminated.includes(index))return state;
  const moves=state.moves+Number(bodyMove);
  if(index!==q.correct)return {...state,moves,misses:state.misses+1,mistakes:state.mistakes+1,eliminated:[...state.eliminated,index],feedback:'Thử lại nhé! Con còn các lựa chọn khác.',tone:'bad'};
  return {...state,advanceLocked:true,moves,index:state.index+1,correct:state.correct+Number(state.misses===0),coins:state.coins+answerCoins(state.misses),misses:0,eliminated:[],feedback:q.explanation?'Tuyệt vời! '+q.explanation:'Tuyệt vời! Con đã trả lời đúng.',tone:'good'};
}
