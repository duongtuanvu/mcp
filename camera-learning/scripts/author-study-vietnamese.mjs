// Grade-specific original Vietnamese study material. Coverage is intentionally a starter subset.
export function authorVietnameseBanks(){
 const levels=['medium','hard','very-hard'],out=[],unique=a=>[...new Set(a)],other=(a,x)=>unique(a).filter(y=>y!==x),cap=s=>s[0].toUpperCase()+s.slice(1);
 const phonics=[
 ['01','vowel','a','ba ca la ma na ta xa ha'],['02','onset','b','ba bé bà bố bò bút bàn bánh'],
 ['03','onset','c','ca cá cò cua cơm cây cát cốc'],['04','vowel','e','me ve tre xe'],['04','vowel','ê','bê dê lê kê'],
 ['06','vowel','o','bo co lo to'],['07','vowel','ô','bô cô tô hô'],['08','onset','d','da dê dừa dây'],['08','onset','đ','đa đò đá đèn'],['09','vowel','ơ','bơ cờ mơ thơ'],['11','onset','k','kê kì kéo kính'],
 ['12','onset','h','hoa hè hồ hát'],['12','onset','l','lá lê lúa lợn'],['13','vowel','u','tu ru lu thu'],['13','vowel','ư','tư thư sư hư'],['14','onset','ch','cha chó chè chim'],['14','onset','kh','kha khế khó khăn'],['16','onset','m','má mèo mưa mũ'],['16','onset','n','na no nơ nón'],['17','onset','g','gà gỗ gạo gấu'],['17','onset','gi','gia giò giấy giường'],
 ['18','onset','gh','ghế ghi ghé ghim'],['18','onset','nh','nhà nhỏ nhện nhím'],['19','onset','ng','ngà ngô ngủ ngựa'],['19','onset','ngh','nghe nghỉ nghệ nghĩ'],
 ['21','onset','r','rau rễ rổ rùa'],['21','onset','s','sáo sữa sông sách'],['22','onset','t','ta tô túi táo'],['22','onset','tr','tre trâu trăng trống'],['23','onset','th','thỏ thư thuyền thơ'],
 ['24','rime','ua','cua múa lúa chùa'],['24','rime','ưa','mưa dưa đưa cưa'],['26','onset','ph','phở phà phố phấn'],['26','onset','qu','quà quế quả quạt'],['27','onset','v','ve vở voi vải'],['27','onset','x','xe xô xà xoài'],
 ['29','tone','huyền','bà mè cò dừa'],['29','tone','sắc','lá cá bé mía'],['29','tone','hỏi','cỏ tủ vở bưởi'],['29','tone','ngã','mũ cũ gỗ sữa'],['29','tone','nặng','mạ cọ bọ lụa'],
 ['31','rime','an','ban bàn lan than'],['31','rime','ăn','ăn căn chăn khăn'],['31','rime','ân','cân sân chân dân'],['32','rime','on','con non son tròn'],['32','rime','ôn','bốn môn tôn khôn'],['32','rime','ơn','sơn lớn mơn trơn'],
 ['33','rime','en','sen đen len kèn'],['33','rime','ên','bên tên lên nến'],['33','rime','in','tin pin xin chín'],['33','rime','un','bún run hun thun'],['34','rime','am','cam nam lam chàm'],['34','rime','ăm','tăm năm chăm trăm'],['34','rime','âm','tâm mâm lâm cầm'],
 ['36','rime','om','bom gom khóm lom'],['36','rime','ôm','tôm hôm ôm đốm'],['36','rime','ơm','cơm rơm thơm bơm'],['37','rime','em','kem nem tem xem'],['37','rime','êm','đêm nệm thêm đệm'],['37','rime','im','tim chim kim lim'],['37','rime','um','chùm cúm khum sum'],
 ['38','rime','ai','mai vai tai hai'],['38','rime','ay','tay bay hay cay'],['38','rime','ây','cây mây dây tây'],['39','rime','oi','voi còi mòi roi'],['39','rime','ôi','vôi xôi đôi gối'],['39','rime','ơi','bơi chơi mới trời'],['41','rime','ui','vui túi mũi núi'],['41','rime','ưi','gửi ngửi'],
 ['42','rime','ao','sao cao dao áo'],['42','rime','eo','mèo bèo kéo heo'],['43','rime','au','rau màu cau sau'],['43','rime','âu','trâu cầu nâu sâu'],['43','rime','êu','kêu rêu lều đều'],['44','rime','iu','dịu chịu líu níu'],['44','rime','ưu','cừu lưu cứu hưu'],
 ['46','rime','ac','bác lạc nhạc vạc'],['46','rime','ăc','mắc tắc sắc bắc'],['46','rime','âc','bậc gấc giấc tấc'],['47','rime','oc','bóc góc sóc tóc'],['47','rime','ôc','cốc ốc gốc dốc'],['47','rime','uc','cúc múc lục bục'],['47','rime','ưc','mực nức sức tức'],
 ['48','rime','at','hát cát mát bát'],['48','rime','ăt','mắt cắt bắt đắt'],['48','rime','ât','đất mật lật gật'],['49','rime','ot','bọt sọt ngọt hót'],['49','rime','ôt','bột một cột đốt'],['49','rime','ơt','ớt vợt bớt rớt'],
 ['51','rime','et','nét rét sét hét'],['51','rime','êt','tết mệt hết kết'],['51','rime','it','vịt mít bịt khít'],['52','rime','ut','bút hút cút mút'],['52','rime','ưt','mứt nứt đứt dứt'],
 ['53','rime','ap','cáp sáp nạp tháp'],['53','rime','ăp','bắp cặp gặp lắp'],['53','rime','âp','cấp tập gấp đập'],['54','rime','op','họp góp chóp bóp'],['54','rime','ôp','hộp lốp xốp ốp'],['54','rime','ơp','lớp hợp chớp khớp'],
 ['56','rime','ep','dép chép ghép nép'],['56','rime','êp','bếp nếp xếp'],['56','rime','ip','nhịp kịp dịp'],['56','rime','up','cúp chụp búp úp'],['57','rime','anh','chanh bánh xanh cành'],['57','rime','ênh','kênh mênh chênh lênh'],['57','rime','inh','kính tính xinh hình'],
 ['58','rime','ach','sách gạch vạch mạch'],['58','rime','êch','ếch lệch chệch nghếch'],['58','rime','ich','lịch kịch thích tích'],['59','rime','ang','bàng sáng làng thang'],['59','rime','ăng','trăng răng măng tăng'],['59','rime','âng','nâng vâng tầng bâng'],
 ['61','rime','ong','ong sóng bóng trong'],['61','rime','ông','sông bông công rồng'],['61','rime','ung','sung thùng cùng vung'],['61','rime','ưng','gừng rừng mừng lưng'],['62','rime','iêc','tiệc việc chiếc biếc'],['62','rime','iên','biển tiên điện hiền'],['62','rime','iêp','tiếp thiệp hiệp diệp'],
 ['63','rime','iêng','tiếng miếng riêng giếng'],['63','rime','iêm','tiêm kiếm điểm liềm'],['64','rime','iêt','viết biết tiết miết'],['64','rime','iêu','diều chiều tiêu hiểu'],['66','rime','uôi','chuối muối suối đuôi'],['66','rime','uôm','buồm nhuộm muỗm'],
 ['67','rime','uôc','đuốc thuốc luộc buộc'],['67','rime','uôt','chuột ruột tuốt suốt'],['68','rime','uôn','chuồn buồn muốn luôn'],['68','rime','uông','chuông xuồng cuống ruộng'],['69','rime','ươi','tươi cười lưới bưởi'],['69','rime','ươu','hươu bướu rượu'],
 ['71','rime','ươc','nước thước bước lược'],['71','rime','ươt','lướt ướt mượt trượt'],['72','rime','ươm','bướm gươm lượm ướm'],['72','rime','ươp','mướp cướp ướp'],['73','rime','ươn','vườn lươn sườn vươn'],['73','rime','ương','đường gương trường hương'],
 ['74','rime','oa','hoa loa xoa khoá'],['74','rime','oe','xòe loe khoe'],['76','rime','oan','ngoan toán khoan đoàn'],['76','rime','oăn','xoăn thoăn'],['76','rime','oat','thoát hoạt loạt đoạt'],['76','rime','oăt','ngoắt thoắt hoắt'],['77','rime','oai','xoài khoai ngoài thoải'],['77','rime','uy','huy thủy tuy suy'],['78','rime','uân','xuân tuần huấn thuần'],['78','rime','uât','xuất luật suất thuật'],['79','rime','uyên','thuyền chuyện tuyển huyện'],['79','rime','uyêt','tuyết huyệt nguyệt']
 ];
 const names=['Lan','Nam','Mai','An','Hoa','Bình','Minh','Hà','Vy','Tú','Huy','Linh'];
 const scenes=[['đọc','sách','hay'],['vẽ','tranh','đẹp'],['tưới','cây','non'],['gấp','giấy','mỏng'],['chọn','vải','đỏ'],['lau','bàn','bẩn'],['xếp','ghế','nhỏ'],['rửa','cốc','bẩn'],['cắt','dây','dài'],['mang','túi','nặng'],['mở','hộp','to'],['nhặt','lá','khô']];
 const pairs=[['chăm chỉ','siêng năng','lười biếng'],['dũng cảm','gan dạ','nhút nhát'],['thật thà','trung thực','gian dối'],['vui vẻ','hớn hở','buồn bã'],['nhanh nhẹn','lanh lợi','chậm chạp'],['hiền lành','hiền hậu','hung dữ'],['yên tĩnh','tĩnh lặng','ồn ào'],['rộng rãi','thoáng đãng','chật hẹp']];
 const spell=[['nghỉ ngơi','ngỉ ngơi','nghĩ ngơi','nghỉ ngơy','việc thư giãn sau khi làm việc'],['chăm chỉ','trăm chỉ','chăm trỉ','chăm chĩ','tính chịu khó học tập'],['giữ gìn','dữ gìn','giữ dìn','giử gìn','việc bảo vệ đồ dùng'],['sạch sẽ','xạch sẽ','sạch sẻ','xạch sẻ','trạng thái không bẩn'],['xinh xắn','sinh xắn','xinh sắn','xinh xắng','vẻ đẹp dễ thương'],['rực rỡ','dực rỡ','rực rở','dực rở','màu sắc sáng nổi bật'],['kể chuyện','kễ chuyện','kể chuyễn','kễ chuyễn','việc thuật lại một câu chuyện'],['quét nhà','qét nhà','quết nhà','quét nhả','việc dùng chổi làm sạch sàn']];
 const punct=[['Bạn đang đọc gì','?','câu hỏi'],['Em thích đọc sách','.','câu kể'],['Ôi, bông hoa đẹp quá','!','câu cảm'],['Mẹ đang nấu cơm','.','câu kể'],['Ai đang gõ cửa','?','câu hỏi'],['Hôm nay trời nắng','.','câu kể'],['Bạn có khỏe không','?','câu hỏi'],['Chao ôi, trời đẹp quá','!','câu cảm']];
 const comp=[['mặt hồ','tấm gương','phẳng và sáng'],['trăng tròn','chiếc đĩa','hình tròn'],['mây trắng','bông','màu trắng'],['tiếng suối','tiếng đàn','âm thanh êm dịu'],['hàng cây','đội quân','đứng thành hàng'],['mặt trời','quả cầu lửa','tròn và rực sáng'],['giọt sương','hạt ngọc','trong và sáng'],['cánh đồng','tấm thảm','trải rộng']];
 const pers=[['gió','thì thầm','thổi'],['mưa','gõ cửa','rơi'],['cây','vẫy tay','lay động'],['mặt trời','mỉm cười','chiếu sáng'],['sóng','chạy đùa','vỗ bờ'],['trăng','nhìn em','tỏa sáng'],['hoa','chào em','nở'],['suối','hát','chảy']];
 const multi=[['chân','chân em','chân bàn','bộ phận nâng đỡ phía dưới'],['mắt','mắt em','mắt lưới','lỗ nhỏ trên lưới'],['mũi','mũi em','mũi thuyền','phần nhô ra phía trước'],['đầu','đầu em','đầu đường','phần ở vị trí bắt đầu'],['tay','tay em','tay ghế','phần để đặt tay'],['lưng','lưng em','lưng ghế','phần tựa phía sau'],['cổ','cổ em','cổ chai','phần hẹp gần miệng chai'],['miệng','miệng em','miệng giếng','phần mở phía trên']];
 const con=[['Vì trời mưa','nên sân ướt','Vì – nên','nguyên nhân – kết quả'],['Tuy trời lạnh','nhưng Lan vẫn đi học','Tuy – nhưng','tương phản'],['Nếu chăm luyện tập','thì em sẽ tiến bộ','Nếu – thì','điều kiện – kết quả'],['Vì quên ô','nên Nam bị ướt','Vì – nên','nguyên nhân – kết quả'],['Tuy đường xa','nhưng Mai vẫn đến đúng giờ','Tuy – nhưng','tương phản'],['Nếu tưới nước vừa đủ','thì cây có đủ nước','Nếu – thì','điều kiện – kết quả'],['Vì đèn đã tắt','nên phòng tối','Vì – nên','nguyên nhân – kết quả'],['Tuy bài khó','nhưng An không bỏ cuộc','Tuy – nhưng','tương phản']];
 const stories={
 1:[['cho bạn mượn bút','Bạn viết xong','Bạn cảm ơn'],['giúp mẹ gấp áo','Áo được xếp gọn','Mẹ khen'],['đọc sách ở lớp','Bé biết thêm một từ','Bé rất vui'],['rửa tay trước khi ăn','Tay đã sạch','Bé ngồi ăn cơm'],['nhặt bút bị rơi','Bé trả bút cho bạn','Bạn nhận lại bút'],['tưới cây','Cây có thêm nước','Bé cất bình tưới'],['quan sát đàn kiến','Kiến bò thành hàng','Bé kể cho bạn'],['ngắm lá cờ ở sân trường','Lá cờ bay','Bé đứng nhìn']],
 2:[['tập buộc dây giày','Dây hay tuột','Bé nhờ mẹ chỉ và tập lại','Bé tự buộc được dây'],['chuẩn bị bài đọc','Bé đọc còn vấp','Bé đọc từng câu thật chậm','Bé đọc rõ hơn'],['làm diều với bạn','Giấy diều bị rách','Bé dán thêm giấy và thử lại','Diều bay lên'],['giúp bà dọn bàn','Một chiếc cốc còn bẩn','Bé rửa cốc rồi lau khô','Bàn sạch gọn'],['chụp ảnh bông hoa','Gió làm hoa rung','Bé đợi gió lặng','Ảnh rõ nét'],['chăm cây ở lớp','Đất trong chậu khô','Bé tưới một ít nước','Đất ẩm hơn'],['mời bạn tham gia trò chơi','Bạn chưa hiểu luật','Bé giải thích từng bước','Bạn cùng chơi'],['tìm hiểu nghề làm gốm','Bé chưa biết nặn đất','Bé xem nghệ nhân làm mẫu','Bé hiểu cách tạo hình'],['vẽ cảnh quê','Bé chưa nhớ màu mái nhà','Bé quan sát nhà trong làng','Bức tranh có màu phù hợp']],
 3:[['làm thí nghiệm giấy nổi','Tờ giấy bị ướt','Bé thử gấp giấy theo hình thuyền','Thuyền nổi lâu hơn'],['chuẩn bị bài giới thiệu sách','Bé quên một chi tiết','Bé mở sách kiểm tra rồi ghi chú','Bài giới thiệu chính xác hơn'],['làm thiệp tặng ông','Bé chưa biết ông thích màu gì','Bé hỏi bà trước khi chọn giấy','Ông thích chiếc thiệp'],['giúp tổ thu gom giấy','Các bạn để giấy lẫn chai nhựa','Bé đặt hai hộp có nhãn riêng','Các bạn phân loại đúng hơn'],['quan sát chim trong vườn','Tiếng động khiến chim bay đi','Bé đứng yên và quan sát từ xa','Bé thấy chim quay lại'],['hoàn thành bài tập nhóm','Hai bạn có ý kiến khác nhau','Bé đề nghị mỗi bạn giải thích lý do','Nhóm thống nhất được cách làm'],['tìm hiểu một di tích','Bé chưa hiểu ý nghĩa tấm bia','Bé đọc bảng giới thiệu và hỏi người hướng dẫn','Bé kể lại được thông tin'],['giảm rác sau buổi liên hoan','Có nhiều cốc dùng một lần','Bé đề nghị mỗi bạn mang bình nước riêng','Buổi sau có ít rác hơn']],
 4:[['hoàn thành tranh chung','Các bạn thích những màu khác nhau','Bé chia phần để mỗi bạn tự chọn màu','Bức tranh giữ nét riêng của từng bạn'],['tìm đường trong khu tham quan','Biển chỉ dẫn có hai hướng','Bé đối chiếu bản đồ rồi hỏi người hướng dẫn','Nhóm đến đúng nơi'],['tạo mô hình cầu','Cầu giấy dễ bị võng','Bé gấp giấy thành nếp và so sánh tải trọng','Mô hình chịu lực tốt hơn'],['tìm hiểu nghề bác sĩ','Bé chỉ biết công việc qua phim','Bé hỏi một bác sĩ về việc học và chăm sóc người bệnh','Bé hiểu thêm trách nhiệm của nghề'],['giúp bạn mới hòa nhập','Bạn ngại phát biểu','Bé mời bạn cùng chuẩn bị một câu hỏi','Bạn mạnh dạn tham gia'],['ghi lại câu chuyện của ông','Có chi tiết bé chưa nhớ chính xác','Bé hỏi lại ông và đối chiếu ảnh cũ','Bản ghi đáng tin cậy hơn'],['giới thiệu làng nghề quê mình','Bé chưa hiểu vì sao nghề thay đổi','Bé hỏi cả thợ lâu năm và người trẻ','Bài giới thiệu có nhiều góc nhìn'],['giải quyết tranh luận ở tổ','Hai bạn liên tục ngắt lời nhau','Bé đề nghị mỗi người nói hết ý rồi cùng tìm điểm chung','Cả tổ thống nhất cách làm']],
 5:[['tổ chức buổi đọc sách','Một số bạn chưa tìm được truyện yêu thích','Bé khảo sát sở thích rồi chia sách theo nhóm','Nhiều bạn tham gia hơn'],['quan sát sự thay đổi của ao','Chỉ quan sát một ngày không đủ thông tin','Bé ghi lại mực nước mỗi tuần','Bé nhận thấy sự thay đổi qua thời gian'],['cải thiện bài thuyết trình','Bản đầu có nhiều ý nhưng thiếu dẫn chứng','Bé sắp xếp lại ý và bổ sung ví dụ có nguồn','Bài thuyết trình thuyết phục hơn'],['dựng tiết mục kịch','Hai diễn viên chưa phối hợp nhịp nhàng','Bé tập riêng đoạn chuyển cảnh rồi ghép lại','Tiết mục liền mạch hơn'],['đề xuất giúp người cao tuổi','Nhu cầu của mọi người không giống nhau','Bé hỏi từng người trước khi phân công nhóm','Việc hỗ trợ phù hợp hơn'],['giới thiệu món ăn quê hương','Có nhiều cách kể về nguồn gốc món ăn','Bé ghi rõ lời kể của từng người và không khẳng định điều chưa kiểm chứng','Bài giới thiệu phân biệt được sự kiện và lời kể'],['làm bài tìm hiểu lịch sử','Hai tài liệu ghi khác nhau về một chi tiết','Bé đối chiếu nguồn và nêu phần chưa chắc chắn','Bài làm trung thực hơn'],['tìm cách tiết kiệm nước','Các bạn đưa ra nhiều đề xuất','Bé chọn cách đo lượng nước trước và sau thử nghiệm','Nhóm có bằng chứng để so sánh hiệu quả']]
 };
 const label={vowel:'chữ cái ghi âm chính',onset:'âm đầu',rime:'vần',tone:'dấu thanh'};
 for(let g=1;g<=5;g++)for(let li=0;li<3;li++){
  const questions=[],seen=new Set(),topic=t=>'vi-g'+g+'-'+t;
  function add(t,text,answer,wrong,explanation){
   const norm=s=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' '),key=norm(text);
   if(seen.has(key))return;
   const w=[], used=new Set([norm(answer)]);for(const x of wrong){if(!used.has(norm(x))){used.add(norm(x));w.push(x);}}
   if(w.length<3)throw Error('VI_OPTIONS: '+g+'/'+li+' '+text);
   const correct=questions.length%4,options=w.slice(0,3);options.splice(correct,0,answer);
   seen.add(key);questions.push({id:g*1000000+li*100000+questions.length+1,subject:3,topic:t,category:t,text,options,correct,explanation});
  }
  if(g===1)for(const [id,k,target,list] of phonics){
   const words=list.split(' '),pool=phonics.filter(x=>x[1]===k&&x[2]!==target),labels=unique(pool.map(x=>x[2])),t=topic('phonics-b'+id),title=label[k];
   for(let i=0;i<words.length;i++){
    const w=words[i],v=words[(i+1)%words.length],p=pool[(i+Number(id))%pool.length],v2=p[3].split(' ')[0],bad=labels.filter(x=>x!==p[2]);
    if(li===0)add(t,'Tiếng “'+w+'” có '+title+' nào?',target,labels,'Tiếng “'+w+'” có '+title+' “'+target+'”.');
    else if(li===1)add(t,'Hai tiếng “'+w+'” và “'+v+'” có chung '+title+' nào?',target,labels,'Cả hai tiếng đều có '+title+' “'+target+'”.');
    else add(t,'Chọn '+title+' của hai tiếng “'+w+'” và “'+v2+'” theo thứ tự.',target+' / '+p[2],[p[2]+' / '+target,target+' / '+bad[0],bad[1]+' / '+p[2]],'Tiếng “'+w+'” có '+title+' “'+target+'”; tiếng “'+v2+'” có '+title+' “'+p[2]+'”.');
   }
  }
  for(let i=0;i<stories[g].length;i++){
   const t=topic('reading-theme'+String(i+1).padStart(2,'0')),n=names[i],r=stories[g][i],d=stories[g].filter((_,j)=>i!==j),sub=s=>s.replaceAll('Bé',n).replaceAll('bé',n),pool=j=>d.map(x=>sub(x[j]));
   if(g===1){
    const [act,x,y]=r,b=sub(x),c=sub(y),p=n+' '+act+'. '+b+'. '+c+'. ';
    if(li===0){
     add(t,p+'Ai là người làm việc được kể ở câu đầu?',n,other(names,n),'Câu đầu nhắc đến '+n+'.');
     add(t,p+n+' làm gì?',act,pool(0),'Câu đầu kể '+n+' '+act+'.');
     add(t,p+'Câu thứ hai kể điều gì?',b,pool(1),'Câu thứ hai kể: '+b+'.');
     add(t,p+'Câu cuối kể điều gì?',c,pool(2),'Câu cuối kể: '+c+'.');
    }else if(li===1){
     add(t,p+'Việc nào được kể trước?',act,[b,c,...pool(0)],'Câu đầu kể việc '+act+'.');
     add(t,p+'Chọn thứ tự của hai câu đầu.',act+' → '+b,[b+' → '+act,pool(0)[0]+' → '+b,act+' → '+pool(1)[0]],'Đọc lần lượt hai câu đầu.');
     add(t,p+'Câu nào xuất hiện ở cuối đoạn?',c,pool(2),'Đọc câu cuối.');
     add(t,p+'Chọn người và việc làm đúng.',n+' – '+act,other(names,n).map(x=>x+' – '+act),'Câu đầu kể về '+n+'.');
    }else{
     add(t,p+'Chọn ý đúng của hai câu đầu.',act+'; '+b,[act+'; '+pool(1)[0],pool(0)[0]+'; '+b,pool(0)[1]+'; '+pool(1)[1]],'Đối chiếu hai câu đầu.');
     add(t,p+'Chọn ba sự việc theo thứ tự được kể.',act+' → '+b+' → '+c,[b+' → '+act+' → '+c,c+' → '+b+' → '+act,act+' → '+c+' → '+b],'Thứ tự là câu một, câu hai, câu ba.');
     add(t,p+'Chi tiết nào ở câu cuối?',c,[act,b,...pool(2)],'Đọc câu cuối.');
     add(t,p+'Chọn cặp người và chi tiết ở câu thứ hai.',n+' / '+b,[n+' / '+pool(1)[0],names[(i+1)%12]+' / '+b,names[(i+2)%12]+' / '+pool(1)[1]],'Đối chiếu hai câu đầu.');
    }
   }else{
    const [goal,x,y,z]=r,b=sub(x),c=sub(y),e=sub(z),p=n+' muốn '+goal+'. '+b+'. '+c+'. '+e+'. ';
    if(li===0){
     add(t,p+n+' muốn làm gì?',goal,pool(0),'Câu đầu nêu mục đích: '+goal+'.');
     add(t,p+'Khó khăn ban đầu là gì?',b,pool(1),'Câu thứ hai nêu: '+b+'.');
     add(t,p+n+' xử lý thế nào?',c,pool(2),'Câu thứ ba nêu: '+c+'.');
     add(t,p+'Kết quả được kể là gì?',e,pool(3),'Câu cuối nêu: '+e+'.');
    }else if(li===1){
     add(t,p+'Chọn thứ tự đúng của khó khăn và cách xử lý.',b+' → '+c,[c+' → '+b,e+' → '+c,pool(1)[0]+' → '+c],'Khó khăn xuất hiện trước, sau đó là cách xử lý.');
     add(t,p+'Vì sao '+n+' cần tìm cách xử lý?',b,pool(1),'Cần giải quyết khó khăn “'+b+'”.');
     add(t,p+'Hành động nào được kể ngay trước kết quả?',c,pool(2),'Câu thứ ba kể hành động trước câu cuối.');
     add(t,p+'Cặp mục đích và kết quả nào khớp đoạn?',goal+' / '+e,[goal+' / '+pool(3)[0],pool(0)[0]+' / '+e,pool(0)[1]+' / '+pool(3)[1]],'Đối chiếu câu đầu và câu cuối.');
    }else{
     add(t,p+'Cặp chi tiết nào cho thấy cách xử lý có kết quả?',c+' / '+e,[c+' / '+pool(3)[0],pool(2)[0]+' / '+e,b+' / '+pool(3)[1]],'Cần cả hành động và kết quả thực tế được kể.');
     add(t,p+'Chọn ý tóm tắt đúng mục đích, khó khăn và cách xử lý.',goal+' / '+b+' / '+c,[goal+' / '+pool(1)[0]+' / '+c,pool(0)[0]+' / '+b+' / '+c,goal+' / '+b+' / '+pool(2)[0]],'Ba chi tiết phải khớp ba câu đầu.');
     add(t,p+'Kết quả nào được đoạn văn trực tiếp xác nhận?',e,pool(3),'Chỉ kết quả này được nêu trong đoạn.');
     add(t,p+'Nếu bỏ câu thứ ba, người đọc sẽ thiếu thông tin nào?',c,[goal,b,e],'Câu thứ ba giải thích cách xử lý khó khăn.');
    }
   }
  }
  for(const [good,b1,b2,b3,meaning] of spell){
   const q=li===0?'Chọn cụm từ viết đúng chỉ '+meaning+'.':li===1?'Cần ghi '+meaning+'. Cách viết nào đúng?':'Khi kiểm tra bài viết về '+meaning+', chọn cụm từ không mắc lỗi chính tả.';
   add(topic('spelling'),q,good,[b1,b2,b3],'Cụm từ viết đúng là “'+good+'”.');
  }
  for(let i=0;i<scenes.length;i++){
   const n=names[i],[v,o,adj]=scenes[i],s=n+' đang '+v+' '+o+' '+adj+'.',pred='đang '+v+' '+o,base=n+' '+pred+'.';
   if(g===1){
    const t=topic('sentences');
    if(li===0)add(t,'Câu nào viết đúng chữ hoa và dấu chấm về '+n+'?',base,[base.slice(0,-1),base.slice(0,-1)+'?',base.slice(0,-1)+','],'Câu kể viết hoa đầu câu và dùng dấu chấm ở cuối.');
    else if(li===1)add(t,'Xếp các từ “'+o+' / '+n+' / đang '+v+'” thành câu.',base,[o+' đang '+v+' '+n+'.','Đang '+v+' '+n+' '+o+'.',n+' '+o+' đang '+v+'.'],'Câu kể nêu người thực hiện, hoạt động và sự vật.');
    else add(t,'Chọn câu nêu đủ người và việc '+v+' '+o+' của '+n+'.',base,[n+' đang '+v+'.','Đang '+v+' '+o+'.',n+' '+o+'.'],'Câu đúng nêu đủ người và việc làm.');
    continue;
   }
   const k=i%3,labels=g<=3?['sự vật','hoạt động','đặc điểm','số lượng']:['danh từ','động từ','tính từ','không thuộc ba nhóm trên'],words=[o,v,adj],w=words[k],t=topic(g===2?'word-objects':g===3?'word-classes':g===4?'language-w17':'language-w01');
   if(li===0)add(t,s+' Từ “'+w+'” thuộc nhóm nào?',labels[k],other(labels,labels[k]),'“'+w+'” thuộc nhóm '+labels[k]+'.');
   else if(li===1)add(t,s+' Chọn từ thuộc nhóm '+labels[k]+'.',w,other(words,w).concat(['đang']),'“'+w+'” thuộc nhóm '+labels[k]+'.');
   else {const k2=(k+1)%3,l1=labels[k],l2=labels[k2];add(t,s+' Xếp “'+w+'” và “'+words[k2]+'” vào nhóm tương ứng.',l1+' / '+l2,[l2+' / '+l1,l1+' / '+l1,labels[(k+2)%3]+' / '+l2],'“'+w+'” thuộc nhóm '+l1+'; “'+words[k2]+'” thuộc nhóm '+l2+'.');}
   if(g===2){
    const t=topic('sentence-types');
    if(li===0)add(t,'Câu “'+base+'” nêu điều gì?','hoạt động của '+n,['đặc điểm của '+n,'giới thiệu '+n,'một câu hỏi'],'Câu kể việc '+n+' đang '+v+'.');
    else if(li===1)add(t,'Chọn câu nêu hoạt động của '+n+'.',base,[n+' rất vui.',n+' là học sinh.','Chiếc '+o+' rất '+adj+'.'],'Câu “'+base+'” nêu hoạt động.');
    else add(t,'Chọn câu nêu hoạt động rồi câu nêu đặc điểm của '+n+' theo thứ tự.',base+' '+n+' rất vui.',[n+' rất vui. '+base,n+' là học sinh. '+base,base+' '+n+' đang đi.'],'Câu đầu kể việc làm, câu sau nêu đặc điểm.');
   }
   if(g===3||g===4){
    const t=topic(g===3?'sentence':'language-w20'),a=g===3?'bộ phận trả lời Ai?':'chủ ngữ',b=g===3?'bộ phận trả lời Làm gì?':'vị ngữ';
    if(li===0)add(t,'Trong câu “'+base+'”, '+a+' là gì?',n,[v,o,pred],'“'+n+'” là người thực hiện.');
    else if(li===1)add(t,'Trong câu “'+base+'”, '+b+' là gì?',pred,[n,v,n+' đang'],'“'+pred+'” nêu hoạt động.');
    else add(t,'Xác định '+a+' và '+b+' trong câu “'+base+'”.',n+' / '+pred,[pred+' / '+n,n+' đang / '+v+' '+o,n+' '+v+' / '+o],'Tách người thực hiện và hoạt động: '+n+' / '+pred+'.');
   }
   if(g===4){
    const time=['Buổi sáng','Buổi trưa','Chiều nay','Hôm qua'][i%4],place=['ở sân trường','trong lớp','ở nhà','trong vườn'][i%4],x=time+', '+n+' '+v+' '+o+' '+place+'.',t=topic('language-w25');
    if(li===0)add(t,'Trong câu “'+x+'”, trạng ngữ chỉ thời gian là gì?',time,[n,v,place],'“'+time+'” cho biết khi nào.');
    else if(li===1)add(t,'Trong câu “'+x+'”, bộ phận nào cho biết nơi chốn?',place,[time,n,v],'“'+place+'” cho biết ở đâu.');
    else add(t,'Xác định bộ phận chỉ thời gian và nơi chốn trong câu “'+x+'”.',time+' / '+place,[place+' / '+time,n+' / '+place,time+' / '+v],'“'+time+'” trả lời Khi nào?; “'+place+'” trả lời Ở đâu?');
   }
   if(g===5){
    const p='bạn ấy',sentence=base+' '+cap(p)+' rất vui.',t=topic('language-w02');
    if(li===0)add(t,'Trong “'+sentence+'”, từ ngữ nào thay cho '+n+'?',p,[v,o,'vui'],'“'+p+'” thay cho '+n+'.');
    else if(li===1)add(t,'Trong “'+sentence+'”, “'+p+'” chỉ ai?',n,[names[(i+1)%12],names[(i+2)%12],o],'Từ thay thế chỉ chủ thể ở câu trước.');
    else add(t,'Chọn cách nối hai câu tránh lặp tên '+n+' mà giữ nguyên người được nói đến.',sentence,[base+' '+n+' rất vui.',base+' '+o+' rất vui.',base+' '+names[(i+1)%12]+' rất vui.'],'Dùng “'+p+'” để thay thế tên '+n+'.');
   }
  }
  if(g>=2&&g<=4)for(const [s,m,why] of punct){
   const t=topic(g<4?'punctuation':'language-w34'),marks=['.','?','!',','];
   if(li===0)add(t,'Điền dấu kết thúc phù hợp: “'+s+'___”',m,other(marks,m),'Đây là '+why+', dùng dấu '+m+'.');
   else if(li===1)add(t,'Chọn cách viết đúng câu “'+s+'” với dấu kết thúc.',s+m,other(marks,m).map(x=>s+x),'Đây là '+why+', dùng dấu '+m+'.');
   else add(t,'Trong câu “'+s+'___”, cặp dấu và mục đích nào phù hợp?',m+' – '+why,['? – câu kể','. – câu hỏi','! – câu kể'],'Đây là '+why+', dùng dấu '+m+'.');
  }
  if(g>=3)for(let i=0;i<pairs.length;i++){
   const [x,y,z]=pairs[i],bad=pairs.filter((_,j)=>i!==j).map(x=>x[1]),t=topic(g===3?'syn-ant':g===4?'antonyms-review':'language-w05'),ans=g===4?z:y,rel=g===4?'trái':'gần';
   if(li===0)add(t,'Từ nào '+rel+' nghĩa với “'+x+'”?',ans,[g===4?y:z,...bad],'“'+x+'” và “'+ans+'” có nghĩa '+(g===4?'trái ngược':'gần')+' nhau.');
   else if(li===1)add(t,'Chọn cặp từ '+rel+' nghĩa có chứa “'+x+'”.',x+' / '+ans,[x+' / '+(g===4?y:z),...bad.map(v=>x+' / '+v)],'“'+x+'” và “'+ans+'” là cặp phù hợp.');
   else add(t,'Chọn từ gần nghĩa rồi từ trái nghĩa với “'+x+'” theo thứ tự.',y+' / '+z,[z+' / '+y,y+' / '+bad[0],bad[1]+' / '+z],'“'+y+'” gần nghĩa; “'+z+'” trái nghĩa với “'+x+'”.');
  }
  if(g===3)for(let i=0;i<comp.length;i++){
   const [x,y,p]=comp[i],d=comp.filter((_,j)=>i!==j),s=cap(x)+' như '+y+'.',t=topic('comparison');
   if(li===0)add(t,'Trong câu “'+s+'”, '+x+' được so sánh với gì?',y,d.map(x=>x[1]),'Từ “như” nối '+x+' với '+y+'.');
   else if(li===1)add(t,'Trong câu “'+s+'”, cặp sự vật được so sánh là gì?',x+' / '+y,[x+' / '+d[0][1],d[1][0]+' / '+y,d[2][0]+' / '+d[2][1]],'Hai sự vật nằm hai bên từ “như”.');
   else add(t,'Vì sao hình ảnh so sánh “'+s+'” phù hợp?',p,d.map(x=>x[2]),'Hai sự vật có nét tương đồng: '+p+'.');
  }
  if(g===4)for(const [x,y,z] of pers){
   const s=cap(x)+' '+y+'.',t=topic('language-w10');
   if(li===0)add(t,'Câu nào dùng nhân hóa để tả '+x+'?',s,[cap(x)+' '+z+'.','Em nhìn '+x+'.','Em nghe tiếng '+x+'.'],'Dùng hành động “'+y+'” của người để tả sự vật.');
   else if(li===1)add(t,'Trong câu “'+s+'”, từ ngữ nào tạo nhân hóa?',y,[x,z,'em'],'“'+y+'” gợi hành động của người.');
   else add(t,'Cách viết nào làm '+x+' được miêu tả như con người?',s,[cap(x)+' đang '+z+'.','Em đứng bên '+x+'.','Có '+x+' ở đó.'],'Cách viết dùng hành động của người để tả sự vật.');
  }
  if(g===5){
   for(let i=0;i<multi.length;i++){
    const [w,l,f,p]=multi[i],d=multi.filter((_,j)=>i!==j),t=topic('language-w07');
    if(li===0)add(t,'Từ “'+w+'” trong “'+f+'” có nghĩa nào?',p,d.map(x=>x[3]),'Trong cụm từ này, “'+w+'” có nghĩa là '+p+'.');
    else if(li===1)add(t,'Cặp cụm từ nào cho thấy hai nghĩa khác nhau của “'+w+'”?',l+' / '+f,[l+' / '+l,f+' / '+f,d[0][1]+' / '+d[0][2]],'Một nghĩa chỉ bộ phận cơ thể; cụm còn lại dùng nghĩa chuyển.');
    else add(t,'Chọn cách giải thích sự khác biệt giữa “'+l+'” và “'+f+'”.','bộ phận cơ thể / '+p,['bộ phận cơ thể / '+d[0][3],p+' / bộ phận cơ thể','cả hai đều chỉ bộ phận cơ thể'],'Nghĩa của từ phụ thuộc vào ngữ cảnh.');
   }
   for(const [x,y,c,r] of con){
    const s=x+' '+y+'.',t=topic('language-w16'),cs=['Vì – nên','Tuy – nhưng','Nếu – thì','Không chỉ – mà còn'];
    if(li===0)add(t,'Trong “'+s+'”, cặp kết từ là gì?',c,other(cs,c),'Cặp “'+c+'” nối hai vế theo quan hệ '+r+'.');
    else if(li===1)add(t,'Câu “'+s+'” thể hiện quan hệ nào giữa hai vế?',r,other(['nguyên nhân – kết quả','tương phản','điều kiện – kết quả','tăng tiến'],r),'Cặp “'+c+'” thể hiện '+r+'.');
    else add(t,'Chọn cặp kết từ và quan hệ phù hợp với “'+s+'”.',c+' / '+r,[c+' / tăng tiến','Không chỉ – mà còn / '+r,other(cs,c)[0]+' / '+r],'Cần xác định cả cặp kết từ và quan hệ ý nghĩa.');
   }
  }
  const counts=new Map();for(const q of questions)counts.set(q.topic,(counts.get(q.topic)||0)+1);
  if([...counts.values()].filter(x=>x>=4).length<5)throw Error('VI_TOPIC_COVERAGE '+g+'/'+li);
  out.push({schemaVersion:1,grade:g,subject:3,level:levels[li],questions});
 }
 return out;
}
