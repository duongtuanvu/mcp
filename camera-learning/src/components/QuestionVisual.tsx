import {diagramDataUrl} from '../game/question-visual.mjs';
export function QuestionVisual({visual,compact=false,study=false}:{visual?:unknown;compact?:boolean;study?:boolean}){
 if(!visual)return null;
 // Optional illustrations belong to worksheets; the game prompt remains self-contained.
 if(!study&&typeof visual==='object'&&'usage' in visual&&visual.usage==='practice')return null;
 try{return <img src={diagramDataUrl(visual)} alt={typeof visual==='object'&&'alt' in visual&&typeof visual.alt==='string'?visual.alt:'Hình minh họa câu hỏi'} style={{display:'block',width:'100%',maxWidth:compact?520:680,maxHeight:compact?160:320,objectFit:'contain',margin:'6px auto',background:'#fff',borderRadius:8}}/>;}
 catch{return <p role="alert">BANK_DIAGRAM_INVALID: Không hiển thị được hình câu hỏi.</p>;}
}
