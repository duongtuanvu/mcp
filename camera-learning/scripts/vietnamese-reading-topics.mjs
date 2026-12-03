// Original, short stories. Each row records actor, location, goal, obstacle, action and outcome.
// Reading tasks use facts in the passage; no external knowledge or textbook story is needed.
const themes={
 'vi-g2-reading-theme01':[
 ['An','phòng ngủ','tự gấp chăn','chăn bị lệch','trải chăn phẳng rồi gấp lại','chăn nằm gọn trên giường'],
 ['Mai','góc học tập','soạn cặp đi học','thiếu vở Toán','xem thời khóa biểu rồi lấy vở','cặp có đủ sách vở'],
 ['Nam','sân nhà','tập buộc dây giày','dây giày tuột','tháo nút rồi buộc lại','hai chiếc giày được buộc chắc'],
 ['Vy','nhà bếp','rót nước uống','cốc đặt sát mép bàn','đưa cốc vào giữa bàn rồi rót','nước không bị đổ'],
 ['Hà','phòng khách','cất đồ chơi','các mảnh ghép lẫn lộn','xếp mảnh theo từng hộp','sàn nhà sạch và gọn'],
 ['Tú','bàn ăn','tự chuẩn bị bữa sáng','quên lấy thìa','lấy thìa từ ngăn tủ','bữa sáng đã sẵn sàng'],
 ['Linh','hiên nhà','tự lau dép','dép còn dính bùn','rửa bùn rồi dùng khăn lau','đôi dép sạch hơn'],
 ['Bình','bàn học','tập viết chữ','bút chì bị cùn','gọt bút rồi viết chậm','các chữ rõ nét'],
 ['Thảo','phòng tắm','tự giặt khăn tay','khăn còn bọt xà phòng','xả khăn thêm bằng nước sạch','khăn không còn bọt'],
 ['Huy','cửa ra vào','treo áo mưa','áo còn ướt','giũ nước rồi treo lên móc','nước không nhỏ vào sàn'],
 ['Ngọc','vườn nhà','tưới cây của mình','bình tưới hết nước','lấy thêm nước vào bình','cây được tưới đủ'],
 ['Khoa','bàn thủ công','tự làm bìa vở','bìa giấy chưa vừa vở','đo lại rồi cắt giấy','bìa ôm vừa quyển vở'],
 ['Liên','phòng đọc','xếp sách lên kệ','sách bị đặt ngược','xoay sách cùng chiều','tên sách dễ nhìn'],
 ['Phúc','sân trước','tập quét lá','lá bay trở lại','gom lá vào giỏ nhỏ','sân không còn lá rụng'],
 ['Trang','phòng riêng','chọn quần áo','áo bị dính bụi','đổi sang áo sạch','Trang mặc đồ sạch'],
 ['Quân','bếp nhỏ','cất hộp cơm','nắp hộp chưa khít','đặt nắp ngay ngắn rồi ấn xuống','hộp cơm được đóng kín'],
 ],
 'vi-g2-reading-theme02':[
 ['Lan','lớp học','chuẩn bị tiết vẽ','thiếu màu xanh','mượn bút màu của bạn','bức tranh có đủ màu'],
 ['Minh','thư viện trường','tìm một quyển truyện','chưa biết vị trí kệ','hỏi cô thủ thư','tìm được quyển truyện'],
 ['Hương','sân trường','chơi nhảy dây','dây bị rối','cùng bạn gỡ dây','cả nhóm chơi được'],
 ['Bảo','cổng trường','giúp bạn tìm lớp','bạn chưa biết đường','dẫn bạn đến đúng cửa lớp','bạn vào lớp kịp giờ'],
 ['Yến','phòng âm nhạc','tập hát cùng lớp','chưa nhớ lời hát','nghe cô hát rồi hát theo','Yến nhớ lời hát hơn'],
 ['Duy','vườn trường','chăm luống hoa','đất khô','lấy nước tưới quanh gốc','luống hoa được tưới'],
 ['Chi','bàn học','làm bài thủ công','miếng giấy dán bị lệch','gỡ nhẹ rồi dán lại','tấm thiệp ngay ngắn'],
 ['Sơn','phòng thể dục','xếp bóng vào rổ','một quả lăn ra xa','nhặt quả bóng rồi cất vào rổ','dụng cụ được cất đủ'],
 ['Hạnh','hành lang','giữ đường đi sạch','có mẩu giấy dưới đất','nhặt giấy bỏ vào thùng','hành lang sạch hơn'],
 ['Đức','góc đọc sách','trả sách đã đọc','không nhớ kệ cũ','xem nhãn trên gáy sách','đặt sách đúng kệ'],
 ['My','bảng lớp','trình bày bài giải','quên ghi đáp số','đọc lại bài và bổ sung','bài giải đầy đủ'],
 ['Tùng','bàn nhóm','cùng bạn ghép tranh','thiếu một mảnh','tìm mảnh dưới bàn','bức tranh được ghép xong'],
 ['Hân','phòng học','cho bạn mượn bút','bút của bạn hết mực','đưa bạn chiếc bút dự phòng','bạn tiếp tục viết'],
 ['Long','khu rửa tay','rửa tay trước giờ ăn','vòi nước chưa tắt','khóa vòi sau khi rửa','nước không chảy phí'],
 ['Thư','bảng tin trường','đọc lịch trực nhật','chưa thấy tên mình','đọc lần lượt từng dòng','Thư biết ngày trực'],
 ['Tâm','phòng sinh hoạt','tập kể chuyện','quên đoạn cuối','xem lại tranh gợi ý','Tâm kể hết câu chuyện'],
 ],
 'vi-g3-reading-theme01':[
 ['Hòa','bờ hồ','quan sát chim','tiếng động làm chim bay xa','đứng yên và quan sát từ xa','chim quay lại đậu trên cành'],
 ['Khôi','gian bếp','thử làm bánh','bột bị vón','rây bột rồi trộn nhẹ','hỗn hợp bột mịn hơn'],
 ['Hạ','vườn thực nghiệm','gieo hạt đậu','một khay thiếu ánh sáng','chuyển khay tới nơi sáng vừa đủ','khay được đặt ở nơi có ánh sáng'],
 ['Lộc','sân chơi','thử thả diều','dây diều mắc vào cỏ','gỡ dây và chọn chỗ thoáng','diều bay lên cao'],
 ['Uyên','xưởng thủ công','đan vòng giấy','hai đầu giấy dễ bung','chồng hai mép rồi dán chắc','chiếc vòng giữ được hình tròn'],
 ['Trí','bảo tàng','ghi chép về mô hình','chưa hiểu tấm bảng chú thích','đọc lại và hỏi người hướng dẫn','hiểu được cách mô hình hoạt động'],
 ['Quỳnh','sân nhà văn hóa','chụp ảnh bóng cây','ảnh bị tối','đổi góc chụp để đón ánh sáng','hình bóng cây rõ hơn'],
 ['Vũ','bàn thí nghiệm','làm chong chóng giấy','cánh chong chóng không cân','chỉnh các cánh cho đều','chong chóng quay đều hơn'],
 ['Diệp','phòng khách','học một điệu nhảy','hay quên động tác giữa','tập chậm từng động tác','nhớ được trình tự động tác'],
 ['Hải','bãi cỏ','tìm hiểu dấu chân','vết chân bị nước làm mờ','quan sát vết khác ở chỗ đất khô','nhìn rõ hình vết chân'],
 ['Trâm','góc sáng tạo','làm cầu bằng que gỗ','mặt cầu bị nghiêng','chỉnh hai chân cầu bằng nhau','cầu đứng cân bằng'],
 ['Phong','nhà kính','quan sát lá cây','lá đặt chồng lên nhau','tách từng lá rồi so sánh','nhận ra hình dạng của từng lá'],
 ['Bích','phòng trưng bày','vẽ lại một chiếc bình','bản vẽ chưa cân đối','quan sát lại miệng và thân bình','bản vẽ giống chiếc bình hơn'],
 ['Kiên','sân tập','tập tung bóng vào rổ','bóng thường rơi trước rổ','điều chỉnh lực tung và tập lại','bóng rơi gần rổ hơn'],
 ['Nga','góc nhạc cụ','thử gõ nhịp','nhịp gõ lúc nhanh lúc chậm','nghe nhịp mẫu rồi gõ đều','giữ được nhịp ổn định'],
 ['Toàn','bàn học ở nhà','làm mô hình thuyền giấy','nếp gấp bị lệch','mở giấy và gấp lại theo đường giữa','hai bên thuyền cân đối'],
 ],
 'vi-g3-reading-theme04':[
 ['Đạt','nhà văn hóa','chuẩn bị buổi đọc sách chung','ghế ngồi chưa đủ','cùng mọi người kê thêm ghế','khách có chỗ ngồi'],
 ['Vân','đường làng','giúp người đi bộ qua chỗ lầy','lối đi bị phủ bùn','báo người lớn để đặt tấm ván','người lớn làm lối đi an toàn'],
 ['Cường','sân khu phố','thu gom chai nhựa','các chai nằm lẫn trong rác','đeo găng và phân loại chai','chai được gom riêng để tái chế'],
 ['Lý','trạm đọc cộng đồng','sắp xếp sách quyên góp','sách thiếu nhãn phân loại','ghi nhãn theo nhóm tuổi','mọi người dễ tìm sách phù hợp'],
 ['Thắng','chợ nhỏ','giúp bác bán hàng nhặt rau','túi rau bị rách','nhờ bác lấy túi khác và nhặt rau','rau được đựng gọn'],
 ['Oanh','hội trường','chuẩn bị phần quà chung','các hộp thiếu phiếu tên','đối chiếu danh sách rồi gắn phiếu','các hộp được ghi đúng tên'],
 ['Hùng','vườn cộng đồng','chăm cây mới trồng','một gốc cây bị nghiêng','nhờ người lớn dựng cọc đỡ','gốc cây được giữ thẳng'],
 ['Nhi','điểm sinh hoạt thiếu nhi','đón một bạn mới','bạn chưa quen ai','giới thiệu bạn với cả nhóm','bạn tham gia trò chơi'],
 ['Tiến','sân chung cư','tổ chức trò chơi tập thể','vài bạn chưa hiểu luật','giải thích luật bằng ví dụ','các bạn biết cách tham gia'],
 ['Cúc','phòng họp tổ dân phố','làm biển chỉ đường','chữ trên biển quá nhỏ','viết lại chữ to và rõ','người xem đọc được biển'],
 ['Châu','điểm thu gom giấy','chuẩn bị giấy cũ để chuyển đi','giấy bị lẫn vật liệu khác','tách giấy ra và buộc thành bó','giấy được đóng gọn'],
 ['Tuấn','bến xe buýt','giúp bà tìm đúng tuyến','bà chưa đọc được bảng tuyến','chỉ dòng thông tin trên bảng','bà biết số tuyến cần đi'],
 ['Như','khu vui chơi','nhắc nhau giữ gìn đồ dùng chung','một ghế bị lung lay','báo người phụ trách để sửa','ghế được đánh dấu chờ sửa'],
 ['Khánh','sân đình','chuẩn bị triển lãm tranh','một tranh chưa được treo','cùng người phụ trách treo đúng vị trí','bộ tranh được trưng bày đầy đủ'],
 ['Ngân','phòng tiếp nhận đồ dùng','phân loại áo quyên góp','áo lớn nhỏ để lẫn','xếp áo theo từng cỡ','người nhận dễ chọn đúng cỡ'],
 ['Bằng','khu thể thao','giữ lối đi không bị chắn','bóng và túi để giữa lối','nhờ các bạn cất vào khu quy định','lối đi thông thoáng'],
 ]
};
const pick=(r,a)=>a[Math.floor(r()*a.length)];
const pairs=(a,b)=>`${a} → ${b}`;
const sentence=(a)=>a[0].toLocaleUpperCase('vi')+a.slice(1)+'.';
function passage(row){const [who,where,goal,problem,action,outcome]=row;return `${who} ở ${where} để ${goal}. ${sentence(problem)} ${who} ${action}. Cuối cùng, ${outcome}.`;}
export function vietnameseReadingFamily(topicId){const pool=themes[topicId];if(!pool)return null;
 return {forms:2,flexForms:true,generate(level,form,r){
  const a=pick(r,pool),others=[...pool.filter(x=>x!==a)],bad=[];while(bad.length<3)bad.push(...others.splice(Math.floor(r()*others.length),1));
  const [who,where,goal,problem,action,outcome]=a;
  let text,answer,wrong,explanation,task;
  const p=passage(a);
  if(level===0&&form===0){task='reading-goal';text=`${p} ${who} muốn làm gì?`;answer=goal;wrong=bad.map(x=>x[2]);explanation=`Câu đầu cho biết ${who} muốn ${goal}.`;}
  else if(level===0){task='reading-action';text=`${p} ${who} đã làm gì để giải quyết khó khăn?`;answer=action;wrong=bad.map(x=>x[4]);explanation=`Câu thứ ba kể rằng ${who} ${action}.`;}
  else if(level===1&&form===0){task='reading-sequence';text=`${p} Chọn thứ tự đúng của hai sự việc.`;answer=pairs(problem,action);wrong=[pairs(action,problem),pairs(action,goal),pairs(outcome,action)];explanation=`Khó khăn xảy ra trước: ${problem}. Sau đó ${who} ${action}.`;}
  else if(level===1){task='reading-cause';text=`${p} Vì sao ${who} phải ${action}?`;answer=problem;wrong=bad.map(x=>x[3]);explanation=`Vì ${problem}, ${who} cần ${action} để giải quyết khó khăn.`;}
  else if(form===0){task='reading-evidence';text=`${p} Chi tiết nào cùng cho thấy ${who} đã xử lý khó khăn và có kết quả?`;answer=pairs(action,outcome);wrong=[pairs(action,bad[0][5]),pairs(bad[1][4],outcome),pairs(problem,goal)];explanation=`${who} ${action}, sau đó ${outcome}. Hai chi tiết cho thấy việc giải quyết có kết quả.`;}
  else{task='reading-summary';text=`${p} Chọn ý tóm tắt đúng mục đích và việc ${who} làm.`;answer=pairs(goal,action);wrong=[pairs(goal,bad[0][4]),pairs(bad[1][2],action),pairs(bad[2][2],bad[2][4])];explanation=`Mục đích là ${goal}. Khi gặp khó khăn, ${who} đã ${action}.`;}
  return {text,answer,wrong,explanation,audit:{kind:'vietnamese-reading',form:task,story:a,reasoning:level+1,semanticKey:JSON.stringify([task,a.slice(1)])}};
 }};
}
