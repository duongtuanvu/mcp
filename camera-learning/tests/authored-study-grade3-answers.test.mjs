import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Independently specified solution oracles for the authored pilot.
// Arithmetic is expressed as operations on the givens, not copied from the answer index.
// Linguistic/selection items have explicitly reviewed expected text.
const qty=(n,u='')=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+(u?' '+u:'');
const time=(m)=>Math.floor(m/60)+' giờ'+(m%60?' '+String(m%60).padStart(2,'0')+' phút':'');
const minute=(m)=>qty(m,'phút');
const cash=(n)=>qty(n,'đồng');
const square=(n)=>qty(n,'cm²');
const cm=(n)=>qty(n,'cm');
const metre=(n)=>qty(n,'m');
const expected={
medium:[
 [qty(30000+5000+200+40+6),'Hàng nghìn',qty(9999+1),qty(Math.max(42105,42015,41250,40521)),'Bảy mươi nghìn năm trăm linh sáu',qty(Math.round(6347/100)*100),qty(50000-1),qty(8*1000),'2 405; 2 450; 2 504; 2 540',qty(12700+100)],
 [qty(24+36-15),qty(8*7+9),qty(45/5+12),qty((18+12)/3),qty(72-8*6),qty(9*(15-8)),qty(420-135),qty(48/6),'6 × 6',qty(54/9*4)],
 [qty(20/4,'viên'),cm(30/5),'Một phần ba',qty(42/6),qty(24/3,'quyển'),'Một phần tư',qty(9*2,'bạn'),qty(35/7,'quả'),qty(64/8),'Một phần ba'],
 ['Thương '+Math.floor(29/4)+', dư '+29%4,qty(Math.floor(32/6),'hộp'),qty(7*6),qty(53%8),qty(25/5,'túi'),qty(9*4+2),qty(5),qty(41%6,'bạn'),qty(63/9),qty(47%10,'quả')],
 [qty(12+12+5,'chiếc'),qty(24+24-8,'quả'),qty(8+8*3,'bông'),qty(5*6-8,'chiếc'),qty(65-18-12,'quả'),qty(36/4*2,'học sinh'),qty(15+15+9,'trang'),qty(7*8+6,'ghế'),qty(3*5-4,'kg'),qty(42/6-2,'nhãn')],
 [square(8*3),square(6*6),cm(40/8),'cm²','Hình chữ nhật',square(4*4),square(9*5),square(3*2*3),square(7*7),cm(32/4)],
 [cm(9*4),cm(2*(12+5)),cm(4+6+7),cm(28/4),cm(8+5+9),metre(2*(15+10)),cm(8+6),cm(3+5+4+6),cm(24/4),cm(2*(7+3))],
 [time(7*60+30),minute(60),minute(35-10),'6 giờ chiều','9 giờ tối',minute(6*5),time(17*60-16*60),minute(3*5),time(9*60+45+15),minute(2*60)],
 [cash(10000-6000),cash(2*8000),qty(20000/5000,'tờ'),cash(10000+5000),cash(9000+6000),cash(30000-22000),cash(3*2000),cash(25000-20000),cash(2*20000),cash(12000/2)],
 ['Chi',qty(8+11,'cây'),'Lê',qty(14-10,'trang'),'Nhóm C',qty(14+16,'bạn'),qty(20-17,'quyển'),'Buổi trưa',qty(8+9+10,'học sinh'),'Chi']
],
hard:[
 [qty(Number([1,3,6,8].sort().join(''))),qty(60000+2000+90),qty((8-5)*1000),qty([12350,12503,12305,12530].sort((a,b)=>b-a)[1]),qty(Math.round(Math.round(24680/1000)*1000/10000)*10000),qty(3750+250),qty(15704),qty(5*10000-5),qty(8572),qty(10001-9995-1,'số')],
 [qty(240-6*9+14),qty((25-16)*7),qty(96/3+8*4),'48 : (4 + 4)',qty((84-39)/5),qty(7*(18-9)-7*8),qty(375+198+25+2),qty(45/3+18),'8 × 6',qty(9*(7-5))],
 [qty(28-28/4,'quả'),qty(6*8,'chiếc'),qty(45-45/5,'nhãn'),cm(56-56/7),qty(6*3-6,'quyển'),qty(32-32/4,'viên'),qty(5*8+7,'cây'),qty(18/3+30/3,'chiếc'),qty(63-63/9,'trang'),qty(24-24/4,'chiếc')],
 [qty(Math.ceil(38/4),'bàn'),qty(57%6,'quả'),qty(9*8+4),metre(5-43%5),qty(45),qty((68-5)/7,'nhãn'),qty(9-74%9,'chiếc'),qty(9*6+8),qty(87-3*10,'quyển'),qty(64%9,'quả')],
 [qty(9*12-25,'chai'),qty(48+48*2,'kg'),qty((36-36/3)/4,'học sinh'),qty((72-16)/7,'viên'),qty(126+126-47,'cây'),qty(8*9-14,'học sinh'),qty((96-24)/8,'hạt'),qty(145*3-145,'quyển'),qty(12+12+3,'km'),qty(135/5-18,'quyển')],
 [cm(Math.sqrt(9*4)),square(10*6-2*6),square((5+2)**2-5**2),square(4*3*4),square(24+35),square(3*5),square(Math.sqrt(64)*3),square((72/8)**2),square(8*6/2),square(6*6-7*5)],
 [cm(2*(16+16/2)),cm((44/4+2)*4),cm(36/2-7),cm(31-9-12),metre(2*2*(20+12)),cm(2*(10+4)-6*4),cm(2*(7*2+7)),metre(2*(18+10)-2),cm(2*3),cm(40/2-12)],
 [time(8*60+40+35),minute(16*60+20-(15*60+50)),time(7*60+25+70),time(10*60+5-35),minute(25+10+20),minute(20*60+15-19*60),time(7*60+15-20),time(4*30),time(14*60+58+5),time(8*60+25+45-5)],
 [cash(40000-2*9000-7000),cash(36000/6*4),cash(50000-28000-7000),cash((4000+6000)*2),cash(3*10000+2*5000-32000),cash(30000/5*3),cash(5000*6-19000),'Không, thiếu '+cash(12000-(55000-26000-18000)),cash(48000-30000-15000),cash(40000-8000*4)],
 [qty(35+32,'kg'),qty(24+31-27,'quyển'),qty(9+7,'học sinh'),qty(21-12,'cây'),qty(120-37-25-42,'chiếc'),qty(80-14-20-17-19,'trang'),qty(27-18,'điểm'),qty((16+14)*3,'cây'),qty(46-10+28,'quyển'),qty(8+12+10+14+4*2,'tranh')]
],
'very-hard':[
 [qty(Number([0,2,5,7].sort((a,b)=>b-a).join(''))),qty(3068),qty(40000+700+20+9),qty(58406-10000+100),qty(39978),qty(574),qty(93000),qty(2407*10-2407),qty(25077),'Giảm '+qty(2*1000-3*10)],
 [qty(125+276+75+24),':',qty(12*4-16),'8 × (9 − 3)',qty(64-24/4-(64-24)/4),qty((41+15)/7),'(12 + 6) × 1',qty(9*(8-3)),qty(48/6*3-48/(6*2)),qty((100-60-4)/6)],
 [qty(5*5,'viên'),qty(36-36/4-6,'chiếc'),cm(48-48/6),qty(9*3+8,'quyển'),qty(40-40/5-12,'hạt'),qty(24+24/3,'chiếc'),qty(6*7-14,'bông'),qty(54-2*(54/6),'cây'),qty(32-4-(32/4+4),'viên'),cm(7*8-7)],
 [qty(Math.ceil(53/8),'xe'),qty(9-67%9,'quyển'),qty(84-5*7,'quả'),'Không, còn thiếu '+qty(8-(46-5*8),'bông'),qty(7-1),qty(6*13+5),qty(95-7*8,'chiếc'),qty(37%6,'bạn'),qty((72-5)%7,'viên'),qty(59%9,'viên')],
 [qty((76-8)/4,'viên'),qty(126+126+38,'quyển'),qty(8*12-9,'cây'),qty((96-16)/5,'kg'),qty(6*34+28,'quyển'),qty(18*3-18,'con'),qty(4*23-37,'kg'),qty(108/9*(9-2),'học sinh'),qty(7*24-65-38,'hộp'),metre((90-3*12)/6)],
 [square(6*4-4*1),square(8*8/2),square(9*6-7*7),square((48/6+2)*6),square(3*4*4),square((10-3)*7),square(9*9-3*3),square((36/9)**2),qty(12/3,'hình'),cm(56/8-5)],
 [metre(48/2-15),cm(2*(5*2+5)),cm(2*(11+5)/4),metre(2*(24+16)-3),'Không thay đổi',cm(12+(12+3)+(12+3-4)),cm(56/2-18),cm(2*(3*6+6)),cm(2*(3*4+4)),metre(2*4*18+18)],
 [time(7*60+35+45),time(10*60+15-50),time(14*60+40+35+10),time(10*60+5-(8*60+50)),time(6*60+3-7),minute(18*60+10-(17*60+25)-5),time(8*60+35+10+35),minute(7*60+50-(6*60+45+55)),time(25*3),time(9*60+10+40+5)],
 [cash(50000-3*8000-5000),cash(64000/4),cash(2*20000+10000-18000-27000),cash(2*(6000+3000)+6000),qty(Math.floor((75000-5*9000)/7000),'chiếc'),cash(7*4000-9000),cash(36000/6*4),cash(48000-20000-2*10000-5000),qty(Math.floor((80000-35000-28000)/5000),'chiếc'),cash(50000-3*12000)],
 [qty(24+21,'cây'),qty(150-35-28-42,'lượt'),qty((45-27)/2,'chiếc'),qty(48+36-54,'chiếc'),qty(9+7+8,'em'),qty(100-18-24-16-22,'trang'),'Cả ba luống bằng nhau',qty(18+25+20,'điểm'),qty(16+18+17+15,'học sinh'),qty(15+19+14+3*3,'tranh')]
]};
for(const [level,groups] of Object.entries(expected)){
 test('Authored grade 3 '+level+': independent answer oracles',()=>{
  const {questions}=JSON.parse(readFileSync(new URL('../public/question-banks/3_0_'+level+'.json',import.meta.url),'utf8'));
  const answers=groups.flat();
  assert.equal(questions.length,answers.length);
  for(let i=0;i<answers.length;i++)assert.equal(questions[i].options[questions[i].correct],answers[i],'MM_AUTHORED_ANSWER_MISMATCH '+level+' '+questions[i].id+' '+questions[i].text);
 });
}
