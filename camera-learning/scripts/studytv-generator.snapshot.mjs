export const SUBJECTS=["Toán","Tiếng Anh","Toán tiếng Anh","Tiếng Việt"];
const NAMES=["An","Bình","Chi","Dung","Hà","Lan","Mai","Minh","Nam","Phúc","Quân","Trang","Tuấn","Vy","Yến"];
const EN_NAMES=["Anna","Ben","Lily","Tom","Lucy","Jack","Mary","Sam","Jane","Max"];
const THINGS=["chiếc bút","quyển vở","viên bi","que tính","nhãn vở","quả táo","bông hoa","tấm thẻ"];
const EN_THINGS=["pens","books","marbles","sticks","stickers","apples","flowers","cards"];
const ACTIVITIES=["đọc sách","quét nhà","viết bài","tưới cây","ca hát","nhảy dây","vẽ tranh","chạy bộ","lau bảng","gấp giấy","làm toán","đánh đàn"];
const ADJECTIVES=["xanh","đỏ","đẹp","cao","rộng","nhanh","sạch","tròn","dài","ấm"];
const NOUNS=["dòng sông","cây bàng","mái trường","quyển sách","bông hoa","con mèo","ngọn núi","sân trường","chiếc bàn","cánh đồng"];
const VERBS=["reads","writes","sings","runs","draws","jumps","eats","plays"];
const PLURALS=[["cat","cats"],["dog","dogs"],["book","books"],["pen","pens"],["box","boxes"],["bus","buses"],["baby","babies"],["city","cities"],["child","children"],["mouse","mice"],["leaf","leaves"],["fox","foxes"]];
const ANTONYMS=[["big","small"],["hot","cold"],["happy","sad"],["fast","slow"],["old","young"],["long","short"],["clean","dirty"],["light","heavy"]];
export function generateGradeBank(grade,level="medium") {
  grade=Number(grade);
  if(!Number.isInteger(grade)||grade<1||grade>5) throw new Error("Only grades 1..5 are implemented");
  if(!["medium","hard","very-hard"].includes(level))throw Error("Invalid level");
  const difficulty=["medium","hard","very-hard"].indexOf(level);
  const out=[];
  let contextK=0;
  // Deterministic PRNG (mulberry32) so every build produces the same bank, while answer positions
  // and distractors are spread evenly instead of following a pattern a child could learn.
  let seed=(grade*7919+(difficulty+1)*104729)>>>0;
  const rnd=()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
  const perSubject=[0,0,0,0];
  const add=(subject,text,choices,correct,explanation,category)=>{
    const j=Math.floor(contextK/5), day=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"][j%7];
    const place=["classroom","library","garden","school hall","club room","playground","reading corner","music room","science room"][Math.floor(j/7)%9];
    // The scene label keeps template questions distinguishable without lengthening the sentence
    // the child has to read: the game shows it as a small chip and never reads it aloud.
    let context="";
    if(subject===1)context=day+" · "+place;
    if(subject===3)context=["Thứ Hai","Thứ Ba","Thứ Tư","Thứ Năm","Thứ Sáu","Thứ Bảy","Chủ nhật"][j%7]+" · "+["Lớp học","Thư viện","Sân trường","Phòng đọc","Câu lạc bộ","Vườn trường","Nhà văn hóa","Góc học tập","Phòng sinh hoạt"][Math.floor(j/7)%9];
    if(grade===1&&category==="geometry"&&(subject===0||subject===2))context=(subject===0?"Bài hình học của ":"Geometry task for ")+["An","Bình","Chi","Dung","Hà","Lan","Mai","Minh","Nam","Phúc","Quân","Trang","Tuấn","Vy","Yến"][j%15];
    if(!Number.isInteger(subject)||subject<0||subject>3||choices.length!==4||new Set(choices).size!==4||correct<0||correct>3)
      throw Error("Invalid choices: "+text);
    // Seeded Fisher–Yates: the correct answer lands on A/B/C/D about equally often in every subject.
    const order=[0,1,2,3];
    for(let i=3;i>0;i--){const k=Math.floor(rnd()*(i+1));[order[i],order[k]]=[order[k],order[i]];}
    const q={id:perSubject[subject]++,subject,text,options:order.map(i=>choices[i]),
      correct:order.indexOf(correct),explanation,category};
    if(context)q.context=context;
    out.push(q);
  };
  const numeric=(subject,text,result,explanation,category)=>{
    if(difficulty>0){
      const extra=2+(out.length%7), extra2=1+(out.length%3);
      const subtractFirst=grade===1&&result+extra>100;
      const first=subtractFirst?-extra:extra;
      const second=difficulty===2?(subtractFirst?extra2:-extra2):0;
      if(difficulty===1){
        text+=subject===0?" Sau khi có kết quả, "+(first>=0?"cộng ":"bớt ")+Math.abs(first)+" thì được bao nhiêu?":
          " From that result, "+(first>=0?"add ":"subtract ")+Math.abs(first)+". What is the final number?";
        explanation+=" "+result+(first>=0?" + ":" − ")+Math.abs(first)+" = "+(result+first)+".";
      }else{
        text+=subject===0?" Sau đó "+(first>=0?"cộng ":"bớt ")+Math.abs(first)+", rồi "+(second>=0?"cộng ":"bớt ")+Math.abs(second)+". Kết quả cuối cùng là bao nhiêu?":
          " Then "+(first>=0?"add ":"subtract ")+Math.abs(first)+", and "+(second>=0?"add ":"subtract ")+Math.abs(second)+". What is the final answer?";
        explanation+=" "+result+(first>=0?" + ":" − ")+Math.abs(first)+" = "+(result+first)+
          "; "+(result+first)+(second>=0?" + ":" − ")+Math.abs(second)+" = "+(result+first+second)+".";
      }
      result+=first+second;
    }

    if(!Number.isInteger(result)||result<0)throw Error("Invalid numeric answer");
    // Distractors sit on both sides of the answer (near misses), so "pick the smallest" never works.
    const offsets=result<20?[1,2,3,4]:result<100?[1,2,3,5,10]:[1,2,5,10,20];
    const floor=result>0?1:0, used=new Set([result]);
    const take=(sign)=>{
      for(let tries=0;tries<40;tries++){
        const v=result+sign*offsets[Math.floor(rnd()*offsets.length)];
        if(v>=floor&&!used.has(v)){used.add(v);return true;}
      }
      return false;
    };
    let need=3;
    for(let below=Math.floor(rnd()*4);below>0&&need>0;below--)if(take(-1))need--;
    while(need>0){
      if(!take(1)){let v=result+1;while(used.has(v))v++;used.add(v);}
      need--;
    }
    add(subject,text,[...used].map(String),0,explanation,category);
  };
  for(let k=0;k<500;k++){
    contextK=k;
    const type=k%5, j=Math.floor(k/5);
    const who=NAMES[(j+grade+type)%NAMES.length], enWho=EN_NAMES[(j+grade+type)%EN_NAMES.length];
    const thing=THINGS[(j+type)%THINGS.length], enThing=EN_THINGS[(j+type)%EN_THINGS.length];
    let q="",eq="",val=0,e="",ee="",category="word-problem";
    if(type===0){
      const a=(grade===1?3:20)+j*(grade===1?0:grade+1)+(j%11);
      const b=grade===1?1+Math.floor(j/11):1+(j*3)%(grade*25);
      val=a+b;
      q=`${who} có ${a} ${thing}, được tặng thêm ${b} ${thing}. Hỏi tất cả có bao nhiêu?`;
      eq=`${enWho} has ${a} ${enThing} and gets ${b} more. How many ${enThing} now?`;
      e=ee=`${a} + ${b} = ${val}.`;
    }else if(type===1){
      if(grade===1){
        const a=1+j%9,b=1+Math.floor(j/9);
        val=a+b;
        q=`Có ${a} bạn nam và ${b} bạn nữ. Có tất cả bao nhiêu bạn?`;
        eq=`There are ${a} boys and ${b} girls. How many children are there?`;
        e=ee=`${a} + ${b} = ${val}.`;
      }else{
        const a=2+j%9,b=2+Math.floor(j/9);
        val=a*b;
        q=`Có ${a} hộp bút, mỗi hộp có ${b} chiếc bút. Có tất cả bao nhiêu chiếc?`;
        eq=`There are ${a} boxes with ${b} pens in each. How many pens altogether?`;
        e=ee=`${a} × ${b} = ${val}.`;
      }
    }else if(type===2){
      const start=grade===1?1+j%65:j*(grade+1)+5,step=grade===1?2+j%3:2+j%(grade*3);
      val=start+3*step;category="reasoning";
      q=`Điền số tiếp theo: ${start}, ${start+step}, ${start+2*step}, ...`;
      eq=`What comes next: ${start}, ${start+step}, ${start+2*step}, ...?`;
      e=`Mỗi số tăng ${step} đơn vị. Đáp án là ${val}.`;
      ee=`Add ${step} each time. The answer is ${val}.`;
    }else if(type===3){
      category="geometry";
      if(grade===1){
        const count=1+Math.floor(j/5)%10,sides=[3,4][j%2];
        val=count*sides;
        q=`Có ${count} hình riêng biệt, mỗi hình có ${sides} cạnh. Tổng cộng có bao nhiêu cạnh?`;
        eq=`There are ${count} separate shapes, each with ${sides} sides. How many sides altogether?`;
        e=ee=`${count} × ${sides} = ${val}.`;
      }else{
        const l=4+j,w=2+(j%8);
        if(grade<=3){
          val=2*(l+w);
          q=`Hình chữ nhật dài ${l} cm, rộng ${w} cm. Chu vi là bao nhiêu cm?`;
          eq=`A rectangle is ${l} cm long and ${w} cm wide. Find its perimeter in cm.`;
          e=ee=`(${l} + ${w}) × 2 = ${val}.`;
        }else{
          val=l*w;
          q=`Hình chữ nhật dài ${l} cm, rộng ${w} cm. Diện tích là bao nhiêu cm²?`;
          eq=`Find the area of a ${l} cm by ${w} cm rectangle in cm².`;
          e=ee=`${l} × ${w} = ${val}.`;
        }
      }
    }else{
      category="reasoning";
      const a=grade===1?9+j%70:25+(grade+2)*j;
      const b=grade===1?1+Math.floor(j/10):1+j%Math.max(2,Math.floor(a/4));
      const c=grade===1?1+j%3:1+Math.floor(j/3)%Math.max(2,Math.floor(a/5));
      val=a-b+c;
      q=`Có ${a} viên bi. Cho bạn ${b} viên, rồi được tặng ${c} viên. Hỏi có bao nhiêu viên bi?`;
      eq=`There are ${a} marbles. ${b} are given away and ${c} are received. How many now?`;
      e=ee=`${a} − ${b} + ${c} = ${val}.`;
    }
    numeric(0,q,val,e,category);
    numeric(2,eq,val,ee,category);

    const person=EN_NAMES[(j+type+grade)%EN_NAMES.length];
    if(difficulty===0){
    if(type===0){
      const [word,plural]=PLURALS[j%PLURALS.length];
      add(1,`${person} is learning English. What is the plural of '${word}'?`,
        [plural,word,word.toUpperCase(),word+"'s"],0,`${word} → ${plural}.`,"vocabulary");
    }else if(type===1){
      const verb=VERBS[Math.floor(j/10)%VERBS.length];
      const phrase={reads:"books",writes:"letters",sings:"songs",runs:"in the park",draws:"pictures",jumps:"high",eats:"apples",plays:"football"}[verb];
      add(1,`Complete the sentence about ${person}: '${person} ___ ${phrase}.' (Verb: '${verb.slice(0,-1)}')`,
        [verb,verb.slice(0,-1),"are "+verb,"am "+verb],0,`Use '${verb}' with the singular subject ${person}.`,"grammar");
    }else if(type===2){
      const [word,opposite]=ANTONYMS[Math.floor(j/10)%ANTONYMS.length];
      add(1,`${person} learns opposites. What is the opposite of '${word}'?`,
        [opposite,word,"beautiful","careful"],0,`The opposite of '${word}' is '${opposite}'.`,"vocabulary");
    }else if(type===3){
      const age=6+j%12;
      add(1,`${person} is ${age} years old. Which question asks about age?`,
        ["How old are you?","How old is you?","How old you are?","How age you?"],0,
        "The correct question is: How old are you?","grammar");
    }else{
      const count=2+j;
      add(1,`${person} owns ${count} books. Choose the correct English sentence.`,
        [`${person} has ${count} books.`,`${person} have ${count} books.`,`${person} has ${count} book.`,`${person} is ${count} books.`],0,
        "Use has with a singular subject and plural books.","grammar");
    }

    }else{
      const partner=EN_NAMES[(j+type+grade+4)%EN_NAMES.length];
      const word=PLURALS[j%PLURALS.length];
      const age=6+j%12;
      const day=["Monday","Tuesday","Wednesday","Thursday","Friday"][j%5];
      if(difficulty===1){
        if(type===0){
          add(1,`${person} has one ${word[0]} and ${partner} has two. Which plural word fits the second sentence?`,
            [word[1],word[0],word[0]+"'s",word[0].toUpperCase()],0,
            "The plural of "+word[0]+" is "+word[1]+".","contextual-vocabulary");
        }else if(type===1){
          const verb=VERBS[j%VERBS.length].slice(0,-1);
          add(1,`Choose the verb for '${person} and ${partner} ___ ${j+2} books on ${day}.' (Read)`,
            ["read","reads","reading","is reading"],0,
            "A plural subject uses read without -s.","subject-verb-agreement");
        }else if(type===2){
          add(1,`Read: ${person} has a red bag, but ${partner} has a blue bag. Whose bag is blue?`,
            [partner,person,"Both people","Neither person"],0,
            partner+" has the blue bag.","reading-inference");
        }else if(type===3){
          const first=["reads","draws","plays","sings","writes"][j%5];
          const second=["jumps","walks","cleans","runs","eats"][j%5];
          add(1,`On ${day}, ${person} ${first} first and ${second} afterwards. Which action happens first?`,
            [first,second,"sleeps","swims"],0,
            first+" is stated before "+second+".","event-order");
        }else{
          add(1,`${person} studies in the library on ${day}. Which question asks about the place?`,
            ["Where does "+person+" study?","How old is "+person+"?","When does "+person+" study?","Who is "+person+"?"],0,
            "Where asks about a place.","questions");
        }
      }else{
        const another=EN_NAMES[(j+type+grade+7)%EN_NAMES.length];
        if(type===0){
          const a=2+j,b=a+3,c=a+1;
          add(1,`${person} has ${a} books, ${partner} has ${b}, and ${another} has ${c}. Who has the most?`,
            [partner,person,another,"All have the same number"],0,
            partner+" has "+b+" books, the greatest number.","reading-reasoning");
        }else if(type===1){
          const first=["reads","draws","sings","writes","plays"][j%5];
          const last=["walks","jumps","cleans","cooks","runs"][j%5];
          add(1,`On ${day}, ${person} ${first} before lunch, eats at lunch and ${last} in the evening. Which action is last?`,
            [last,first,"eats","sleeps"],0,
            last+" happens in the evening after lunch.","timeline-inference");
        }else if(type===2){
          const item=["books","pencils","cards","apples","marbles"][j%5];
          add(1,`Which sentence correctly describes ${person} and ${partner} having ${j+2} ${item} together?`,
            [person+" and "+partner+" have "+(j+2)+" "+item+".",
             person+" and "+partner+" has "+(j+2)+" "+item+".",
             person+" and "+partner+" having "+(j+2)+" "+item+".",
             person+" and "+partner+" is "+(j+2)+" "+item+"."],0,
            "A plural subject takes have.","grammar-in-context");
        }else if(type===3){
          const place=["library","park","garden","school","playground"][j%5];
          add(1,`${person} goes to the ${place} on ${day} and stays at home on Sunday. Where is ${person} on ${day}?`,
            ["the "+place,"home","the hospital","the cinema"],0,
            person+" goes to the "+place+" on "+day+".","multi-sentence-reading");
        }else{
          add(1,`It rains on ${day}, so ${person} takes an umbrella to school. Why does ${person} take it?`,
            ["Because it rains","Because it is sunny","Because "+person+" is hungry","Because it is too hot"],0,
            "The umbrella is needed because of the rain.","cause-effect-reading");
        }
      }
    }
    const vn=NAMES[j%NAMES.length],
      act=ACTIVITIES[Math.floor(j/15)%ACTIVITIES.length],
      adj=ADJECTIVES[Math.floor(j/15)%ADJECTIVES.length],
      noun=NOUNS[Math.floor(j/15)%NOUNS.length];
    if(difficulty===0){
    if(type===0) {
      add(3,`Trong câu '${vn} đang ${act}.', cụm từ nào chỉ hoạt động?`,
        [act,vn,noun,adj],0,`'${act}' là hoạt động.`,"grammar");
    }else if(type===1){
      add(3,`Trong bài tập của ${vn}, từ nào chỉ đặc điểm của một đồ vật, ví dụ: '${adj}'?`,
        [adj,act,noun,vn],0,`'${adj}' miêu tả đặc điểm.`,"grammar");
    }else if(type===2){
      add(3,`Trong câu '${vn} ngắm ${noun}.', cụm từ nào chỉ sự vật?`,
        [noun,act,adj,"rất nhanh"],0,`'${noun}' là sự vật.`,"grammar");
    }else if(type===3){
      add(3,`Chọn cặp từ phù hợp: '___ ${vn} ${act} đều đặn ___ bạn ấy tiến bộ.'`,
        ["Vì – nên","Nếu – nhưng","Và – hoặc","Mà – tại"],0,
        "Vì chăm chỉ luyện tập nên tiến bộ.","grammar");
    }else{
      add(3,`Chọn câu có dấu câu đúng về ${vn} và ${noun}.`,
        [`${vn} nhìn thấy ${noun}.`,`${vn} nhìn thấy ${noun}?`,`${vn} nhìn thấy ${noun},`,`${vn} nhìn thấy ${noun}:`],0,
        "Câu kể kết thúc bằng dấu chấm.","punctuation");
    }
    }else{
      const friend=NAMES[(j+grade+type+5)%NAMES.length];
      const place=["thư viện","sân trường","góc học tập","lớp học","công viên"][j%5];
      const first=ACTIVITIES[j%ACTIVITIES.length];
      const second=ACTIVITIES[(j+5)%ACTIVITIES.length];
      if(difficulty===1){
        if(type===0){
          add(3,`Vì ${vn} chăm chỉ ${first} ở ${place} nên bạn ấy tiến bộ. Nguyên nhân của sự tiến bộ là gì?`,
            [vn+" chăm chỉ "+first,vn+" tiến bộ",vn+" bỏ học",vn+" nghỉ chơi"],0,
            "Chăm chỉ luyện tập là nguyên nhân dẫn đến tiến bộ.","nguyên-nhân-kết-quả");
        }else if(type===1){
          add(3,`${vn} ${first} trước khi ${second} ở ${place}. Việc nào xảy ra trước?`,
            [first,second,"ngủ trưa","đi ngủ"],0,
            "Cụm từ trước khi xác định việc "+first+" diễn ra trước.","trình-tự");
        }else if(type===2){
          add(3,`Trong bài viết của ${vn} ở ${place}, từ nào đồng nghĩa với 'siêng năng'?`,
            ["chăm chỉ","lười biếng","ồn ào","chậm chạp"],0,
            "Siêng năng và chăm chỉ có nghĩa gần nhau.","đồng-nghĩa");
        }else if(type===3){
          const count=5+j;
          add(3,`Ở ${place}, ${vn} có ${count} tấm thẻ và ${friend} có ${count+2} tấm. Ai có nhiều thẻ hơn?`,
            [friend,vn,"Hai bạn bằng nhau","Không có bạn nào"],0,
            friend+" có nhiều hơn hai tấm thẻ.","đọc-hiểu-so-sánh");
        }else{
          add(3,`Nếu trời mưa khi ${vn} đến ${place} thì bạn ấy sẽ mang áo mưa. Khi trời mưa, ${vn} sẽ làm gì?`,
            ["mang áo mưa","đi bơi","cất áo mưa","phơi quần áo"],0,
            "Điều kiện trời mưa dẫn đến việc mang áo mưa.","điều-kiện-kết-quả");
        }
      }else{
        if(type===0){
          add(3,`Điền từ nối phù hợp: '___ ${vn} mệt sau khi ${first} ở ${place} ___ bạn ấy vẫn cố gắng.'`,
            ["Tuy – nhưng","Vì – nên","Nếu – thì","Và – hoặc"],0,
            "Tuy ... nhưng ... thể hiện sự tương phản.","quan-hệ-tương-phản");
        }else if(type===1){
          const third=ACTIVITIES[(j+8)%ACTIVITIES.length];
          add(3,`${vn} ${first} trước, ${second} tiếp theo và cuối cùng ${third} ở ${place}. Việc nào diễn ra sau cùng?`,
            [third,first,second,"ngủ trưa"],0,
            "Cụm từ cuối cùng chỉ việc "+third+".","sắp-xếp-sự-việc");
        }else if(type===2){
          add(3,`Bạn của ${vn} là ${friend}. ${friend} ${first} tại ${place}, còn ${vn} ${second}. Ai ${first}?`,
            [friend,vn,"Cả hai bạn","Không bạn nào"],0,
            friend+" là người thực hiện "+first+".","đọc-hiểu-thông-tin");
        }else if(type===3){
          add(3,`Vì ${vn} ${first} đều đặn ở ${place} nên bạn ấy học tiến bộ. Từ nào nêu phẩm chất dẫn đến tiến bộ?`,
            ["chăm chỉ","lười biếng","thờ ơ","nóng vội"],0,
            "Luyện tập đều đặn thể hiện sự chăm chỉ.","suy-luận-phẩm-chất");
        }else{
          add(3,`${vn} hỏi ${friend}: 'Hôm nay chúng ta có ${first} ở ${place} không' Cần điền dấu câu nào vào cuối lời hỏi?`,
            ["?",".",",",":"],0,
            "Đây là lời hỏi, nên đặt dấu hỏi ở cuối.","dấu-câu-trong-hội-thoại");
        }
      }
    }
  }
  const counts=[0,0,0,0],unique=new Set();
  if(out.length!==2000)throw Error("Bank must contain exactly 2000 questions");
  for(const q of out){
    counts[q.subject]++;
    if(new Set(q.options).size!==4)throw Error("Duplicate choices: "+q.text);
    const key=q.subject+"|"+(q.context||"")+"|"+q.text;
    if(unique.has(key))throw Error("Duplicate question: "+key);
    unique.add(key);
    if(q.correct<0||q.correct>3)throw Error("Invalid correct index");
  }
  if(counts.some(n=>n!==500))throw Error("Each subject must have 500 questions");
  return {grade,level,version:3,source:"offline-templates",subjects:SUBJECTS,counts,questions:out};
}
