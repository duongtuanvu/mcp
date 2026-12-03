// Separate arithmetic effort from number reading and diagram recognition.
export const mentalLimit = grade => [0,100,1000,10000,100000,100000][grade];
export const numberReadingTopic = topic => /-(?:num\d+|compare\d+(?:round)?|compose1000|place4|natural4|parity4|round\d+)$/.test(topic);
export function multiplicationFits(grade,a,b){
  const lo=Math.min(Math.abs(a),Math.abs(b)),hi=Math.max(Math.abs(a),Math.abs(b));
  if(grade<=2)return hi<=mentalLimit(grade)&&lo*hi<=mentalLimit(grade);
  if(grade===3)return lo<=9&&hi<=9999&&lo*hi<=10000;
  return (lo<=9&&hi<=999)||(lo<=99&&hi<=99);
}
export function expressionValue(expr){
  if(typeof expr==='number')return expr;
  const [op,...args]=expr, v=args.map(expressionValue);
  switch(op){
    case '+':return v.reduce((a,b)=>a+b,0);
    case '-':return v[0]-v[1];
    case '×':return v.reduce((a,b)=>a*b,1);
    case '÷':return v[0]/v[1];
    case '%':return v[0]%v[1];
    case 'floor':return Math.floor(v[0]/v[1]);
    default:throw Error('BANK_EFFORT_UNKNOWN_OP: '+op);
  }
}
export function expressionFits(grade,expr,{allowPlaceShift=false,cap=mentalLimit(grade)}={}){
  if(typeof expr==='number')return Number.isFinite(expr)&&Math.abs(expr)<=cap;
  const [op,...args]=expr;if(!args.every(x=>expressionFits(grade,x,{allowPlaceShift,cap})))return false;
  const v=args.map(expressionValue);
  const shift=n=>Number.isInteger(n)&&n>=1&&Number.isInteger(Math.log10(n));
  if(op==='×'){let product=1;for(const n of v){if(!multiplicationFits(grade,product,n)&&!(allowPlaceShift&&(shift(n)||shift(product))))return false;product*=n;}}
  if(['÷','%','floor'].includes(op)&&(v[1]===0||(grade>=3&&Math.abs(v[1])>9&&!(allowPlaceShift&&shift(v[1])))))return false;
  const result=expressionValue(expr);return Number.isFinite(result)&&Math.abs(result)<=cap;
}
export function classifyEffort(grade,topic,draft){
  const a=draft.audit;
  if(a.kind==='arithmetic')return Math.max(a.a,a.b,a.c)<=mentalLimit(grade)?'mental':'paper';
  if(a.kind==='multiplicative'){
    if(a.task.startsWith('division-role-'))return 'mental';
    const needsDivision=['missing-group','missing-factor','context-missing-group','context-missing-factor','inverse'].includes(a.task)||(a.op==='div'&&!['missing-total','context-missing-total'].includes(a.task));
    const divisor=['missing-factor','context-missing-factor'].includes(a.task)?a.groups:a.factor;
    const fits=multiplicationFits(grade,a.factor,a.groups)&&a.total<=mentalLimit(grade)&&(!needsDivision||grade<3||divisor<=9);
    return fits?'mental':'paper';
  }
  if(numberReadingTopic(topic))return 'mental';
  if(a.kind==='rational'){
    const values=[...a.a,...a.b,...a.c].map(Math.abs);
    return values.every(x=>x<=1000)&&[a.a[1],a.b[1]].every(x=>x<=100)?'mental':'paper';
  }
  if(a.expr!==undefined){
    const suffix=topic.split('-').at(-1);
    // Multiplication/division by exact powers of ten in place-value and metric-conversion lessons
    // is digit shifting, not written long multiplication/division. Keep other divisors strict.
    const placeShift=/^(length2|mm3|gram3|ml3|mass4|areaunit[45]|volumeunit5|m3unit5|hectare5|pow10int4|decimal(?:round|pow|measure|)?5|fracdecimal5|mapscale5|mulproperties4|distribute4|estimate4|percentof5|percentratio5|pie5)$/.test(suffix);
    const scaled=a.scale??1;
    const cap=mentalLimit(grade)*scaled;
    return expressionFits(grade,a.expr,{allowPlaceShift:placeShift,cap})?'mental':'paper';
  }
  return 'mental';
}
