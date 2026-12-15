// Read-only checks for arithmetic we can derive from a complete prompt.
// No eval, generated questions, floating-point rounding or answer/explanation as an oracle.
const same = ([a,b], [c,d]) => a*d === b*c;
const add = ([a,b], [c,d]) => [a*d+c*b,b*d];
const mul = ([a,b], [c,d]) => [a*c,b*d];
const sub = (a,b) => add(a,[-b[0],b[1]]);
function div(a,[n,d]) {
  if (!n) throw new RangeError("division by zero");
  return mul(a,[d,n]);
}

function clean(s) {
  return s.normalize("NFC").replaceAll("−","-").replaceAll("÷","/").replaceAll("×","*")
    .replace(/(?<=\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/gu,"").trim();
}

// Rational expression grammar with bounded input, precedence and percentages.
export function arithmetic(source) {
  const s=clean(source);
  if (!s || s.length>200) return null;
  const tokens=s.match(/\d+(?:[.,]\d+)?|[^\s]/gu);
  let i=0;
  function atom() {
    const t=tokens[i++];
    let value;
    if (t==="(") {
      value=sum();
      if (tokens[i++]!==")") throw new SyntaxError();
    } else if (t==="-") {
      value=mul([-1n,1n],atom());
    } else {
      if (!/^\d/.test(t)) throw new SyntaxError();
      const [whole,fraction=""]=t.split(/[.,]/);
      value=[BigInt(whole+fraction),10n**BigInt(fraction.length)];
    }
    if (tokens[i]==="%") {
      i++;
      value=div(value,[100n,1n]);
    }
    return value;
  }
  function product() {
    let a=atom();
    while (["*","/",":"].includes(tokens[i])) {
      const op=tokens[i++];
      a=op==="*" ? mul(a,atom()) : div(a,atom());
    }
    return a;
  }
  function sum() {
    let a=product();
    while (["+","-"].includes(tokens[i])) {
      const op=tokens[i++];
      a=op==="+" ? add(a,product()) : sub(a,product());
    }
    return a;
  }
  try {
    const answer=sum();
    return i===tokens.length ? answer : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

// Only match a whole question with unambiguous operations. Never guess from
// the topic, distractors or final number printed in the explanation.
const stories = [
  [/^[\p{L} ]+ có (\d+) [\p{L} ]+\. Bạn được cho thêm (\d+) [\p{L} ]+\. Hỏi có tất cả bao nhiêu [\p{L} ]+\?$/iu, (a,b)=>a+b],
  [/^[\p{L} ]+ has (\d+) [\p{L} ]+ and gets (\d+) more\. How many [\p{L} ]+ are there now\?$/iu, (a,b)=>a+b],
  [/^[\p{L} ]+ có (\d+) [\p{L} ]+\. Bạn cho đi (\d+) [\p{L} ]+\. Còn bao nhiêu [\p{L} ]+\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ has (\d+) [\p{L} ]+ and gives away (\d+)\. How many are left\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ muốn có (\d+) [\p{L} ]+, hiện có (\d+) [\p{L} ]+\. Cần thêm bao nhiêu [\p{L} ]+\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ wants (\d+) [\p{L} ]+ and already has (\d+)\. How many more are needed\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ cho bạn (\d+) [\p{L} ]+ và còn (\d+) [\p{L} ]+\. Lúc đầu có bao nhiêu [\p{L} ]+\?$/iu, (a,b)=>a+b],
  [/^[\p{L} ]+ has (\d+) [\p{L} ]+ left after giving away (\d+)\. How many were there at first\?$/iu, (a,b)=>a+b],
  [/^[\p{L} ]+ dài (\d+) cm\. Cắt bớt (\d+) cm\. Phần còn lại dài bao nhiêu cm\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ is (\d+) cm long\. Cut off (\d+) cm\. How many cm remain\?$/iu, (a,b)=>a-b],
  [/^[\p{L} ]+ dài (\d+) cm\. Cắt đi (\d+) cm rồi cắt thêm (\d+) cm\. Phần còn lại dài bao nhiêu cm\?$/iu, (a,b,c)=>a-b-c],
  [/^[\p{L} ]+ is (\d+) cm long\. Cut off (\d+) cm and then (\d+) cm\. How many cm remain\?$/iu, (a,b,c)=>a-b-c],
  [/^[\p{L} ]+ dài (\d+) cm, một đoạn khác dài (\d+) cm\. Hai đoạn hơn kém nhau bao nhiêu cm\?$/iu, (a,b)=>Math.abs(a-b)],
  [/^[\p{L} ]+ is (\d+) cm long and another is (\d+) cm long\. What is the difference in cm\?$/iu, (a,b)=>Math.abs(a-b)],
  [/^Dùng hai chữ số (\d) và (\d), mỗi chữ số một lần\. Số có hai chữ số lớn hơn lập được là số nào\?$/iu, (a,b)=>Math.max(a*10+b,b*10+a)],
  [/^Use (\d) and (\d) once each\. What is the larger two-digit number\?$/iu, (a,b)=>Math.max(a*10+b,b*10+a)],
  [/^Có (\d+) nhóm, mỗi nhóm có (\d+) [\p{L} ]+\. Có tất cả bao nhiêu [\p{L} ]+\?$/iu, (a,b)=>a*b],
  [/^There are (\d+) groups of (\d+) [\p{L} ]+\. How many altogether\?$/iu, (a,b)=>a*b],
  [/^There are (\d+) [\p{L} ]+\. How many are in one of (\d+) equal groups\?$/iu, (a,b)=>a/b],
  [/^One of (\d+) equal groups contains (\d+) [\p{L} ]+\. How many [\p{L} ]+ are there altogether\?$/iu, (a,b)=>a*b],
  [/^Một [\p{L} ]+ giá (\d+) đồng\. Trả (\d+) đồng thì được trả lại bao nhiêu đồng\?$/iu, (a,b)=>b-a],
  [/^An? [\p{L} ]+ costs (\d+) dong\. You pay (\d+) dong\. How much change do you get\?$/iu, (a,b)=>b-a],
  [/^Một [\p{L} ]+ giá (\d+) đồng, một món khác giá (\d+) đồng\. Mua cả hai hết bao nhiêu đồng\?$/iu, (a,b)=>a+b],
  [/^An? [\p{L} ]+ costs (\d+) dong and another item costs (\d+) dong\. What is the total cost\?$/iu, (a,b)=>a+b],
  [/^Bạn có (\d+) đồng\. Mua [\p{L} ]+ giá (\d+) đồng và món khác giá (\d+) đồng\. Còn bao nhiêu đồng\?$/iu, (a,b,c)=>a-b-c],
  [/^You have (\d+) dong and buy [\p{L} ]+ for (\d+) dong plus another item for (\d+) dong\. How much remains\?$/iu, (a,b,c)=>a-b-c],
  [/^You buy (\d+) [\p{L} ]+ at (\d+) dong each\. How much do you pay in total\?$/iu,(a,b)=>a*b],
  [/^How many minutes pass from (\d{1,2}):([0-5]\d) to (\d{1,2}):([0-5]\d)\?$/iu,(h,m,k,n)=>(k*60+n-h*60-m+1440)%1440],
  [/^The [\p{L} ]+ runs from (\d{1,2}):([0-5]\d) to (\d{1,2}):([0-5]\d), including a (\d+)-minute break\. How many minutes are spent on the activity\?$/iu,(h,m,k,n,r)=>(k*60+n-h*60-m+1440)%1440-r],
  [/^The mean of three numbers is (\d+)\. Two are (\d+) and (\d+)\. Find the third\.$/iu,(m,a,b)=>3*m-a-b],
  [/^Trung bình cộng của ba số là (\d+)\. Hai số đã biết là (\d+) và (\d+)\. Số còn lại là bao nhiêu\?$/iu,(m,a,b)=>3*m-a-b],
  [/^Ba số liệu [\p{L} ]+ lần lượt là (\d+), (\d+), (\d+)\. Trung bình cộng là bao nhiêu\?$/iu,(a,b,c)=>(a+b+c)/3],
  [/^Three values [\p{L} ]+ are (\d+), (\d+), and (\d+)\. What is their mean\?$/iu,(a,b,c)=>(a+b+c)/3],
  [/^Hai số có tổng (\d+), tỉ số số bé và số lớn là (\d+):(\d+)\. Số bé là bao nhiêu\?$/iu,(total,a,b)=>total*a/(a+b)],
  [/^Two numbers add to (\d+) in the ratio (\d+):(\d+)\. Find the smaller number\.$/iu,(total,a,b)=>total*Math.min(a,b)/(a+b)],
  [/^Số gồm (\d) chục và (\d) đơn vị là số nào\?$/iu, (a,b)=>10*a+b],
  [/^Which number has (\d) tens and (\d) ones\?$/iu, (a,b)=>10*a+b],
  [/^Chữ số hàng đơn vị của số (\d+) là chữ số nào\?$/iu, a=>a%10],
  [/^What is the ones digit of (\d+)\?$/iu, a=>a%10],
  [/^Số gồm (\d) trăm, (\d) chục và (\d) đơn vị là số nào\?$/iu, (a,b,c)=>100*a+10*b+c],
  [/^What number has (\d) hundreds, (\d) tens and (\d) ones\?$/iu, (a,b,c)=>100*a+10*b+c],
  [/^Chữ số hàng trăm của số (\d+) có giá trị bằng bao nhiêu\?$/iu, a=>Math.trunc(a/100)%10*100],
  [/^What is the value of the hundreds digit in (\d+)\?$/iu, a=>Math.trunc(a/100)%10*100],
  [/^Hai số có tổng (\d+), hiệu (\d+)\. Số lớn là bao nhiêu\?$/iu, (a,b)=>(a+b)/2],
  [/^Two numbers have a sum of (\d+) and a difference of (\d+)\. Find the larger number\.$/iu, (a,b)=>(a+b)/2],
  [/^Một hình chữ nhật dài (\d+) cm, rộng (\d+) cm\. Diện tích hình chữ nhật là bao nhiêu\?$/iu, (a,b)=>a*b],
  [/^A rectangle is (\d+) cm long and (\d+) cm wide\. What is its area in cm²\?$/iu, (a,b)=>a*b],
  [/^Hình hộp chữ nhật dài (\d+) cm, rộng (\d+) cm, cao (\d+) cm\. Thể tích là bao nhiêu cm³\?$/iu, (a,b,c)=>a*b*c],
  [/^A cuboid is (\d+) cm long, (\d+) cm wide, and (\d+) cm high\. What is its volume in cm³\?$/iu, (a,b,c)=>a*b*c],
  [/^A cuboid has volume (\d+) cm³ and a base (\d+) cm by (\d+) cm\. What is its height in cm\?$/iu, (a,b,c)=>a/(b*c)],
  [/^Hình hộp chữ nhật có thể tích (\d+) cm³, đáy dài (\d+) cm, rộng (\d+) cm\. Chiều cao bằng bao nhiêu cm\?$/iu, (a,b,c)=>a/(b*c)],
  [/^Một người đi được (\d+) km trong (\d+) giờ với vận tốc không đổi\. Vận tốc là bao nhiêu km\/giờ\?$/iu, (a,b)=>a/b],
  [/^A traveller covers (\d+) km in (\d+) hours? at a constant speed\. What is the speed in km\/h\?$/iu, (a,b)=>a/b],
];

function expected(q) {
  if (q.context) return null;
  const text=clean(q.text);
  if (text.length>400) return null;
  if (q.visual) {
    if (!/^(Hình vẽ có bao nhiêu góc|Hai hình A và B có tất cả bao nhiêu góc|How many corners does the shape have|How many corners do shapes A and B have altogether)\?$/iu.test(text)) return null;
    const shapes=q.visual.primitives.filter(p=>p.type!=="text");
    if (shapes.length!== (/A (?:và|and) B/iu.test(text) ? 2 : 1) || shapes.some(p=>p.type==="line")) return null;
    const corners=shapes.reduce((n,p)=>n+(p.type==="polygon" ? p.points.length : p.type==="rect" ? 4 : 0),0);
    return [BigInt(corners),1n];
  }
  const portion=text.match(/^(?:Tìm|Find) (\d+\/\d+|\d+(?:[.,]\d+)?%) (?:của|of) (\d+(?:[.,]\d+)?)(?: [\p{L} ]+)?[.?]?$/iu);
  if (portion && text.length<=160) return mul(arithmetic(portion[1]),arithmetic(portion[2]));
  const direct=text.replace(/^(?:Tính(?: nhanh| giá trị(?: của)?(?: biểu thức)?)?|Calculate|Evaluate|What is)\s*:?\s*/iu,"")
    .replace(/\s*(?:bằng bao nhiêu|=\s*\??)?[.?]?$/iu,"");
  if (/[+*/:-]/u.test(direct) && /^[\d.,+\-*/:()% \s]+$/u.test(direct)) return arithmetic(direct);
  for (const [pattern,answer] of stories) {
    const match=text.match(pattern);
    if (!match) continue;
    const inputs=match.slice(1).map(Number);
    if (inputs.some(x=>x>1_000_000)) return null;
    const n=answer(...inputs);
    return inputs.every(Number.isSafeInteger) && Number.isSafeInteger(n) ? [BigInt(n),1n] : null;
  }
  return null;
}

// Equations are checked separately; a valid equation in a story is NOT proof
// that the question was correctly solved or that the answer key is correct.
function equations(explanation,fail) {
  let checked=0;
  const fragments=clean(explanation).split(/(?:[.;!?](?!\d)|,\s+|(?<!\s):\s+)/u);
  for (const fragment of fragments) {
    if (!fragment.includes("=") || /(?:dư|remainder)/iu.test(fragment)) continue;
    const equation=fragment.match(/(?:^|\s)([\d(][\d.,+\-*/:()% \s]{0,120})\s*=\s*(-?\d+(?:[.,]\d+)?(?:\/\d+)?%?)(?=\s*[\p{L}]|$)/u);
    if (!equation || !/[+*/:-]/u.test(equation[1])) continue;
    const a=arithmetic(equation[1]), b=arithmetic(equation[2]);
    if (!a || !b) continue;
    checked++;
    if (!same(a,b)) fail("explanation.equation",equation[0].trim());
  }
  return checked;
}

export function checkMath(q,fail) {
  let checked=0;
  try {
    checked=equations(q.explanation,fail);
    const answer=expected(q);
    if (answer) {
      const parsed=q.options.map(x=>clean(x).match(/^([\d.,+\-*/()% ]+?)(?:\s+(cm²|cm³|cm|kg|km|g|m|đồng|dong))?$/iu));
      if (parsed.some(x=>!x) || new Set(parsed.map(x=>x[2])).size!==1) return {checked,derived:false};
      const values=parsed.map(x=>arithmetic(x[1]));
      if (values.every(Boolean)) {
        const matches=values.map((x,i)=>same(x,answer)?i:-1).filter(i=>i>=0);
        if (matches.length!==1 || matches[0]!==q.correct) fail("answer.math","matching indexes: "+JSON.stringify(matches));
        return {checked,derived:true};
      }
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    fail("math.undefined",error.message);
  }
  return {checked,derived:false};
}
