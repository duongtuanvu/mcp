// Original vocabulary cards for the optional grade 1–2 programme.
// The first listed words in each unit come from the approved *draft* curriculum; the
// additional words are proposed practice vocabulary, not a claim about the textbook.
// No sentence grammar or audio-only questions: the existing UI speaks the whole question.
// Visual hints are supplementary; the Vietnamese description is the authoritative clue.
const units={
 'en-g1-u01':[['ball','quả bóng','⚽'],['bike','xe đạp','🚲'],['book','quyển sách','📕'],['bag','cái túi','👜'],['bench','ghế dài',''],['bat','gậy đánh bóng','🏏'],['boy','bé trai','👦'],['bird','chim','🐦']],
 'en-g1-u02':[['cake','bánh ngọt','🍰'],['car','ô tô','🚗'],['cat','mèo','🐈'],['cup','cốc uống nước','☕'],['carrot','cà rốt','🥕'],['corn','bắp ngô','🌽'],['cookie','bánh quy','🍪'],['candle','nến','🕯️']],
 'en-g1-u03':[['apple','quả táo','🍎'],['bag','cái túi','👜'],['can','lon kim loại','🥫'],['banana','quả chuối','🍌'],['carrot','cà rốt','🥕'],['egg','quả trứng','🥚'],['grapes','chùm nho','🍇'],['hat','mũ','👒']],
 'en-g1-u04':[['desk','bàn học',''],['dog','chó','🐕'],['door','cánh cửa','🚪'],['duck','vịt','🦆'],['doll','búp bê',''],['bed','giường','🛏️'],['lamp','đèn bàn',''],['drawer','ngăn kéo','']],
 'en-g1-u05':[['fish','cá','🐟'],['chips','khoai tây chiên','🍟'],['chicken','thịt gà','🍗'],['milk','sữa','🥛'],['rice','cơm','🍚'],['bread','bánh mì','🍞'],['soup','súp','🥣'],['pizza','bánh pizza','🍕']],
 'en-g1-u06':[['bell','chuông','🔔'],['pen','bút mực','🖊️'],['pencil','bút chì','✏️'],['book','quyển sách','📕'],['ruler','thước kẻ','📏'],['eraser','cục tẩy',''],['desk','bàn học',''],['chair','ghế','🪑']],
 'en-g1-u07':[['garden','khu vườn',''],['girl','bé gái','👧'],['goat','dê','🐐'],['grass','cỏ',''],['flower','bông hoa','🌼'],['tree','cây','🌳'],['leaf','lá cây','🍃'],['bee','ong','🐝']],
 'en-g1-u08':[['hat','mũ','👒'],['hand','bàn tay','✋'],['head','đầu',''],['ball','quả bóng','⚽'],['tree','cây','🌳'],['bench','ghế dài',''],['bird','chim','🐦'],['kite','diều','🪁'],['hop','nhảy lò cò',''],['hill','đồi',''],['path','lối đi','']],
 'en-g1-u09':[['clock','đồng hồ','🕒'],['lock','ổ khóa','🔒'],['mop','cây lau nhà',''],['box','hộp','📦'],['bottle','chai',''],['cup','cốc uống nước','☕'],['sock','tất','🧦'],['shop','cửa hàng','🏪']],
 'en-g1-u10':[['monkey','khỉ','🐒'],['mango','xoài','🥭'],['mother','mẹ',''],['mouse','chuột','🐁'],['lion','sư tử','🦁'],['bear','gấu','🐻'],['zebra','ngựa vằn','🦓'],['elephant','voi','🐘']],
 'en-g1-u11':[['bus','xe buýt','🚌'],['run','chạy','🏃'],['sun','mặt trời','☀️'],['car','ô tô','🚗'],['bike','xe đạp','🚲'],['stop','dừng lại','🛑'],['road','đường đi',''],['seat','chỗ ngồi','']],
 'en-g1-u12':[['lake','hồ nước',''],['leaf','lá cây','🍃'],['lemon','chanh vàng','🍋'],['boat','thuyền','⛵'],['duck','vịt','🦆'],['fish','cá','🐟'],['frog','ếch','🐸'],['tree','cây','🌳'],['pond','ao',''],['swan','thiên nga','🦢'],['stone','hòn đá','🪨'],['reed','cây sậy','']],
 'en-g1-u13':[['banana','chuối','🍌'],['noodles','mì','🍜'],['nuts','các loại hạt',''],['milk','sữa','🥛'],['rice','cơm','🍚'],['apple','táo','🍎'],['bread','bánh mì','🍞'],['water','nước uống',''],['pear','lê','🍐'],['orange','cam','🍊'],['beans','đậu','🫘'],['salad','rau trộn','🥗']],
 'en-g1-u14':[['teddy bear','gấu bông','🧸'],['tiger','hổ','🐅'],['turtle','rùa','🐢'],['train','tàu hỏa','🚂'],['toy car','ô tô đồ chơi',''],['robot','rô-bốt','🤖'],['kite','diều','🪁'],['doll','búp bê','']],
 'en-g1-u15':[['face','khuôn mặt',''],['father','bố',''],['foot','bàn chân','🦶'],['ball','quả bóng','⚽'],['shoe','giày','👟'],['hand','bàn tay','✋'],['leg','chân','🦵'],['goal','khung thành','🥅']],
 'en-g1-u16':[['water','nước',''],['window','cửa sổ','🪟'],['wash','rửa',''],['wall','bức tường',''],['door','cánh cửa','🚪'],['bed','giường','🛏️'],['table','cái bàn',''],['chair','cái ghế','🪑']],
 'en-g2-u01':[['pizza','bánh pizza','🍕'],['pasta','mì ống','🍝'],['popcorn','bỏng ngô','🍿'],['party','bữa tiệc',''],['cake','bánh sinh nhật','🎂'],['gift','quà tặng','🎁'],['balloon','bóng bay','🎈'],['candle','nến','🕯️']],
 'en-g2-u02':[['kite','diều','🪁'],['bike','xe đạp','🚲'],['kitten','mèo con',''],['ball','quả bóng','⚽'],['dog','chó','🐕'],['tree','cây','🌳'],['flower','bông hoa','🌼'],['bucket','xô','🪣']],
 'en-g2-u03':[['sea','biển','🌊'],['sand','cát',''],['sail','cánh buồm',''],['shell','vỏ sò','🐚'],['boat','thuyền','⛵'],['crab','cua','🦀'],['sun','mặt trời','☀️'],['towel','khăn tắm','']],
 'en-g2-u04':[['rainbow','cầu vồng','🌈'],['river','sông',''],['road','đường',''],['field','cánh đồng',''],['cow','bò','🐄'],['rice','lúa',''],['tree','cây','🌳'],['bridge','cây cầu','🌉']],
 'en-g2-u05':[['question','câu hỏi','❓'],['quiz','bài đố ngắn',''],['square','hình vuông','■'],['circle','hình tròn','●'],['triangle','hình tam giác','▲'],['ruler','thước kẻ','📏'],['pencil','bút chì','✏️'],['book','quyển sách','📕']],
 'en-g2-u06':[['box','hộp','📦'],['fox','cáo','🦊'],['ox','bò đực','🐂'],['pig','lợn','🐖'],['hen','gà mái',''],['horse','ngựa','🐎'],['sheep','cừu','🐑'],['duck','vịt','🦆']],
 'en-g2-u07':[['juice','nước ép','🧃'],['jam','mứt quả',''],['jelly','thạch',''],['jar','lọ','🫙'],['plate','đĩa',''],['spoon','thìa','🥄'],['bowl','bát','🥣'],['fork','nĩa','']],
 'en-g2-u08':[['village','làng',''],['van','xe tải nhỏ','🚐'],['volleyball','bóng chuyền','🏐'],['house','nhà','🏠'],['bridge','cầu','🌉'],['road','đường',''],['garden','vườn',''],['cow','bò','🐄']],
 'en-g2-u09':[['yogurt','sữa chua',''],['yam','củ khoai mỡ',''],['yo-yo','đồ chơi yo-yo','🪀'],['egg','trứng','🥚'],['cheese','phô mai','🧀'],['butter','bơ','🧈'],['milk','sữa','🥛'],['bread','bánh mì','🍞']],
 'en-g2-u10':[['zebra','ngựa vằn','🦓'],['zoo','sở thú',''],['lion','sư tử','🦁'],['giraffe','hươu cao cổ','🦒'],['elephant','voi','🐘'],['hippo','hà mã','🦛'],['monkey','khỉ','🐒'],['crocodile','cá sấu','🐊']],
 'en-g2-u11':[['slide','cầu trượt','🛝'],['swing','xích đu',''],['seesaw','bập bênh',''],['skip','nhảy dây',''],['climb','leo',''],['ball','quả bóng','⚽'],['run','chạy','🏃'],['jump','nhảy lên','']],
 'en-g2-u12':[['grapes','nho','🍇'],['cake','bánh ngọt','🍰'],['tea','trà','🍵'],['juice','nước ép','🧃'],['lemon','chanh vàng','🍋'],['water','nước uống',''],['milk','sữa','🥛'],['cookie','bánh quy','🍪']],
 'en-g2-u13':[['eleven','mười một','11'],['twelve','mười hai','12'],['thirteen','mười ba','13'],['fourteen','mười bốn','14'],['fifteen','mười lăm','15'],['sixteen','mười sáu','16'],['seventeen','mười bảy','17'],['eighteen','mười tám','18']],
 'en-g2-u14':[['brother','anh hoặc em trai',''],['sister','chị hoặc em gái',''],['grandmother','bà',''],['grandfather','ông',''],['mother','mẹ',''],['father','bố',''],['aunt','cô hoặc dì',''],['uncle','chú hoặc cậu','']],
 'en-g2-u15':[['shirt','áo sơ mi','👔'],['shoes','giày','👟'],['shorts','quần đùi','🩳'],['skirt','chân váy',''],['dress','váy liền','👗'],['socks','tất','🧦'],['hat','mũ','👒'],['coat','áo khoác','🧥']],
 'en-g2-u16':[['tent','lều','⛺'],['teapot','ấm trà','🫖'],['torch','đèn pin','🔦'],['rope','dây thừng',''],['campfire','lửa trại',''],['bag','túi','👜'],['map','bản đồ','🗺️'],['bottle','chai','']],
};
const sample=(r,a,n)=>{const copy=[...a],out=[];while(out.length<n)out.push(copy.splice(Math.floor(r()*copy.length),1)[0]);return out;};
const clue=row=>row[2]?`${row[2]} ${row[1]}`:row[1];
const join=(...x)=>x.join(' / ');
const pair=(a,b)=>`${a[0]} – ${b[1]}`;
// Each level has four distinguishable tasks. The semantic key rejects duplicates caused by
// simply changing other options or decorative context. For single-card tasks exactly 8*4 exist.
export function earlyEnglishFamily(topicId){const rows=units[topicId];if(!rows)return null;
 return {forms:6,flexForms:true,generate(level,template,r){
  const [a,b,c,d]=sample(r,rows,4),v=a[0],w=b[0];let text,answer,wrong,form,key;
  if(level===0){
   if(template===0){form='picture-meaning-word';text=`Chọn từ tiếng Anh: ${clue(a)}.`;answer=v;wrong=[b,c,d].map(x=>x[0]);}
   else if(template===1){form='word-meaning';text=`“${v}” nghĩa là gì?`;answer=a[1];wrong=[b,c,d].map(x=>x[1]);}
   else if(template===2){form='word-first-letter';text=`${clue(a)}: điền chữ đầu vào “_${v.slice(1)}”.`;answer=v[0];const candidates=[b[0][0],c[0][0],d[0][0],...'abcdefghijklmnopqrstuvwxyz'].filter(x=>x!==answer);wrong=[...new Set(candidates)].slice(0,3);}
   else if(template===3){form='one-correct-pair';text=`Thẻ từ: ${v}. Chọn cặp đúng.`;answer=pair(a,a);wrong=[pair(a,b),pair(a,c),pair(a,d)];}
   else if(template===4){form='word-last-letter';text=`${clue(a)}: chọn chữ cuối cho “${v.slice(0,-1)}_”.`;answer=v.at(-1);const candidates=[b[0].at(-1),c[0].at(-1),d[0].at(-1),...'abcdefghijklmnopqrstuvwxyz'].filter(x=>x!==answer);wrong=[...new Set(candidates)].slice(0,3);}
   else {form='word-letter-order';const letters=v.replace(/ /g,'').split('');text=`Từ “${v}” (${a[1]}): chọn chữ đầu rồi chữ cuối.`;answer=`${letters[0]} / ${letters.at(-1)}`;const other=['x','q','z','b'].filter(x=>x!==letters[0]&&x!==letters.at(-1));wrong=[`${letters[0]} / ${other[0]}`,`${other[1]} / ${letters.at(-1)}`,`${other[0]} / ${other[1]}`];}
   key=[form,v];
  }else if(level===1){
   if(template===0){form='two-cards-words';text=`Hai thẻ: ${clue(a)} / ${clue(b)}. Chọn hai từ theo thứ tự.`;answer=join(v,w);wrong=[join(w,v),join(v,c[0]),join(d[0],w)];}
   else if(template===1){form='two-words-meanings';text=`Hai từ: ${v} / ${w}. Chọn nghĩa theo thứ tự.`;answer=join(a[1],b[1]);wrong=[join(b[1],a[1]),join(a[1],c[1]),join(d[1],b[1])];}
   else if(template===2){form='correct-one-mismatch';text=`Thẻ “${clue(a)}” bị ghi nhầm là “${w}”. Chọn từ đúng.`;answer=v;wrong=[b,c,d].map(x=>x[0]);}
   else {form='two-pairs-match';text=`Ghép đúng hai thẻ “${v}” và “${w}”.`;answer=join(pair(a,a),pair(b,b));wrong=[join(pair(a,b),pair(b,a)),join(pair(a,c),pair(b,b)),join(pair(a,a),pair(b,d))];}
   key=[form,v,w];
  }else{
   if(template===0){form='swapped-labels';text=`Thẻ 1: ${clue(a)} ghi “${w}”. Thẻ 2: ${clue(b)} ghi “${v}”. Sửa cả hai theo thứ tự.`;answer=join(v,w);wrong=[join(w,v),join(v,c[0]),join(d[0],w)];}
   else if(template===1){form='three-cards-words';text=`${clue(a)} / ${clue(b)} / ${clue(c)}. Chọn ba từ theo thứ tự.`;answer=join(v,w,c[0]);wrong=[join(w,v,c[0]),join(v,c[0],w),join(v,w,d[0])];}
   else if(template===2){form='find-wrong-pair';text=`Tìm một cặp ghép sai trong bốn cặp từ.`;const bad=pair(a,b);answer=bad;wrong=[pair(b,b),pair(c,c),pair(d,d)]; // include all candidates in text to ensure prompt identity
    text+=` Các cặp: ${[answer,...wrong].sort().join('; ')}.`;}
   else {form='three-words-meanings';text=`${v} / ${w} / ${c[0]}. Chọn ba nghĩa theo thứ tự.`;answer=join(a[1],b[1],c[1]);wrong=[join(b[1],a[1],c[1]),join(a[1],c[1],b[1]),join(a[1],b[1],d[1])];}
   key=[form,v,w,c[0]];
  }
  const explanation=level===0?`“${v}” là ${a[1]}.`: `“${v}” là ${a[1]}; “${w}” là ${b[1]}${level===2?`; “${c[0]}” là ${c[1]}`:''}.`;
  return {text,answer,wrong,explanation,audit:{kind:'early-english',form,rows:[a,b,c,d],semanticKey:JSON.stringify(key),reasoning:level+1}};
 }};
}
