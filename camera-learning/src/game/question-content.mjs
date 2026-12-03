export function listeningContentKey(q){
 if(!q?.speech?.mode)return '';
 const options=q.options??[q.answer,...(q.wrong??[])];
 return '|listen:'+JSON.stringify([q.speech.mode,q.speech.segments,options.map(String).sort()]);
}
export function accessibleQuestionText(q){return q?.speech?.fallbackText||q?.text||'';}
const VI=/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/iu;
export const containsVietnamese=s=>VI.test(String(s).normalize('NFC'));
export function splitEnglishSpeech(text){
 const chunks=String(text).normalize('NFC').match(/“[^”]*”|"[^"]*"|\S+/gu)||[];
 const result=[];
 for(const chunk of chunks){
  const lang=containsVietnamese(chunk)?'vi-VN':'en-US';
  const prev=result.at(-1);
  if(prev?.lang===lang)prev.text+=' '+chunk;else result.push({lang,text:chunk});
 }
 return result;
}
export function mixedEnglishSpeech(draft){
 if(![draft.text,draft.answer,...draft.wrong].some(containsVietnamese))return undefined;
 return {segments:splitEnglishSpeech(draft.text),readOptions:true,optionSegments:Object.fromEntries([draft.answer,...draft.wrong].map(x=>[String(x),splitEnglishSpeech(x)]))};
}
