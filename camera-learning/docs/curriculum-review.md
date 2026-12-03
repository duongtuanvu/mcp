# Duyệt curriculum Kết nối tri thức – năm học 2026–2027

**Trạng thái: bản dự thảo, CHƯA DUYỆT. Không triển khai generator hoặc bank v4.**

Phiên bản: `gdpt2018-kntt-2026`. JSON có 1,158 bản ghi bài/unit và 759 chủ đề; trong đó 20 chủ đề chưa gắn vào bài xác minh. Số bản ghi bao gồm môn 2 ánh xạ song song từ môn 0, không phải số bài SGK độc lập.

## 1. Căn cứ, phạm vi và mức độ tin cậy

- [Thông tư 32/2018/TT-BGDĐT](https://vbpl.moj.gov.vn/bogiaoducdaotao/Pages/vbpq-toanvan.aspx?ItemID=146721).
- [Thông tin NXB về Quyết định 3588/QĐ-BGDĐT, bộ sách dùng thống nhất](https://nxbgd.vn/bai-viet/bo-gddt-quyet-dinh-bo-sach-giao-khoa-giao-duc-pho-thong-su-dung-thong-nhat-toan-quoc).
- [Thông báo sử dụng sách năm học 2026–2027 của NXB](https://dangbo.nxbgd.vn/bai-viet/nha-xuat-ban-giao-duc-viet-nam-thong-bao-ve-viec-su-dung-sach-giao-khoa-nam-hoc-2026-2027).
- Các nguồn mục lục chi tiết là nguồn tham khảo thứ cấp, chưa đối chiếu từng trang sách in 2026. Tuần chỉ là ước lượng; tên, trật tự, mốc học kì và phạm vi bài phải được giáo viên xác nhận.
- Theo dõi Thông tư 101/2026/TT-BGDĐT ban hành 30/11/2026, hiệu lực 15/01/2027; không tự áp dụng chương trình chuyển tiếp vào phiên bản 2026–2027.
- Tiếng Anh lớp 1–2 là bổ trợ, không đánh giá ngữ pháp. Môn 2 là toán KNTT bằng tiếng Anh, không phải SGK riêng.
- Không sao chép đoạn đọc, bài tập, tranh hoặc audio của SGK. Câu mẫu bên dưới do người soạn tự viết, không kiểm tra ghi nhớ nội dung nguyên văn sách.

## 2. Thống kê theo môn và lớp

| Môn | Lớp | HK1 (bài/unit) | HK2 (bài/unit) | Chủ đề | Chưa gắn bài | Chủ đề có đủ 9 mẫu |
|---|---:|---:|---:|---:|---:|---:|
| Toán | 1 | 20 | 21 | 22 | 0 | 9 |
| Toán | 2 | 36 | 39 | 44 | 0 | 2 |
| Toán | 3 | 44 | 37 | 65 | 0 | 2 |
| Toán | 4 | 37 | 36 | 51 | 0 | 2 |
| Toán | 5 | 35 | 40 | 58 | 0 | 3 |
| Tiếng Anh | 1 | 8 | 8 | 16 | 0 | 1 |
| Tiếng Anh | 2 | 8 | 8 | 16 | 0 | 1 |
| Tiếng Anh | 3 | 10 | 10 | 20 | 0 | 1 |
| Tiếng Anh | 4 | 10 | 10 | 20 | 0 | 1 |
| Tiếng Anh | 5 | 10 | 10 | 20 | 0 | 1 |
| Toán bằng tiếng Anh | 1 | 20 | 21 | 22 | 0 | 1 |
| Toán bằng tiếng Anh | 2 | 36 | 39 | 44 | 0 | 1 |
| Toán bằng tiếng Anh | 3 | 44 | 37 | 65 | 0 | 1 |
| Toán bằng tiếng Anh | 4 | 37 | 36 | 51 | 0 | 1 |
| Toán bằng tiếng Anh | 5 | 35 | 40 | 58 | 0 | 1 |
| Tiếng Việt | 1 | 83 | 45 | 74 | 2 | 1 |
| Tiếng Việt | 2 | 32 | 30 | 14 | 5 | 1 |
| Tiếng Việt | 3 | 32 | 30 | 15 | 7 | 1 |
| Tiếng Việt | 4 | 32 | 30 | 42 | 3 | 1 |
| Tiếng Việt | 5 | 32 | 30 | 42 | 3 | 1 |

## 3. Quy ước kỹ thuật và nghiệm thu

- `curriculumVersion` xác định phạm vi nội dung; `schemaVersion` xác định cấu trúc file. Không đồng nhất hai trường này với BANK_VERSION đang chạy (v3).
- ID ASCII của bài là ổn định trong phiên bản, ví dụ `math-g1-b21`; chủ đề có ID riêng, ví dụ `math-g1-num100`. Khi chỉnh tên hiển thị, giữ nguyên ID; nếu nội dung thay đổi thực chất, đưa vào phiên bản mới và lập bảng ánh xạ.
- `grades.<grade>.topics` là catalog. Mỗi `lesson.topicIds` tham chiếu các chủ đề; `lesson.skills` và `lesson.levels` chứa phạm vi và tiêu chí cụ thể. Bài ôn tập tham chiếu chủ đề đã xuất hiện, không tạo một dạng câu hỏi giả.
- `needsReview: true` áp dụng toàn bộ vì chưa đối chiếu bản in 2026; `scopeOverride` có độ ưu tiên cao hơn hướng dẫn chủ đề chung. Chủ đề chưa gắn bài có `lessonId: null` trong `unmappedSkillCandidates`; tuyệt đối không dùng để sản xuất bank đến khi đã gắn bài thật.
- Medium: nhận biết/áp dụng trực tiếp. Hard: tăng độ phức tạp nội tại của kiến thức bài. Very-hard: suy luận hoặc vận dụng có mục tiêu; không nối thêm phép tính vô nghĩa, không vượt kiến thức đã dạy.
- Môn Toán: không dùng mẹo đáp án, không có 2 lựa chọn tương đương; các câu hình học phải dùng hình tự vẽ rõ ràng. Lớp 1 số không quá 100, không nhân/chia/phân số và không nhớ/mượn.
- Audio/tranh ở lớp nhỏ: ký hiệu [Audio] và [Hình/Tranh] trong tài liệu là đặc tả tài nguyên cần làm sau khi duyệt. Không hiển thị chữ đáp án trong câu nghe; phải có fallback tương đương, không tạo câu hỏi đòi hình chưa có renderer.
- Đáp án mẫu ở giai đoạn A là đáp án đích để giáo viên duyệt; bốn lựa chọn, giải thích, seed, chỉ số câu và các bài kiểm tra generator thuộc giai đoạn B.

### Những phần chưa đủ để nghiệm thu giai đoạn A

1. Tiếng Anh: đã lập danh mục unit, nhưng chưa xác minh từng Lesson 1/2/3, Review và phân phối tuần, danh mục từ/cấu trúc chính xác trong bản in 2026.
2. Tiếng Việt: có mục lục âm vần/đọc; vị trí chính tả, luyện từ và câu, viết, nói nghe, bài ôn tập chưa được đối chiếu đầy đủ. Lớp 4–5 có ứng viên luyện từ và câu theo tuần, không khẳng định là thành phần chính xác của bài đọc. Lớp 1–3 có kỹ năng chưa gắn bài.
3. Mọi phạm vi số, dạng toán, tên bài và thời điểm dạy phải đối chiếu sách thật, đặc biệt phân số lớp 3–4, số thập phân/tỉ số phần trăm lớp 5 và các bài mới sửa nội dung năm 2026.
4. Chưa kiểm tra trọn bộ câu mẫu 3 × 3 cho mọi chủ đề. Bảng và ví dụ dưới đây là bản duyệt bước 1 và bản mẫu bước 2, không phải bộ câu hỏi hoàn thiện.

## 4. Mục lục chủ đề theo từng môn/lớp/học kì

### Môn 0 – Toán

#### Lớp 1

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-1-ket-noi-tri-thuc-c1139.html](https://loigiaihay.com/sgk-toan-1-ket-noi-tri-thuc-c1139.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-g1-b01` — Các số 0, 1, 2, 3, 4, 5 | Số đến 5 |
| 1 | 1 | `math-g1-b02` — Các số 6, 7, 8, 9, 10 | Số đến 10 |
| 1 | 2 | `math-g1-b03` — Nhiều hơn, ít hơn, bằng nhau | So sánh đến 10 |
| 1 | 3 | `math-g1-b04` — So sánh số | So sánh đến 10 |
| 1 | 4 | `math-g1-b05` — Mấy và mấy | Tách gộp đến 10 |
| 1 | 5 | `math-g1-b06` — Luyện tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10 |
| 1 | 6 | `math-g1-b07` — Hình vuông, hình tròn, hình tam giác, hình chữ nhật | Hình phẳng cơ bản |
| 1 | 7 | `math-g1-b08` — Thực hành lắp ghép, xếp hình | Ghép hình phẳng |
| 1 | 8 | `math-g1-b09` — Luyện tập chung | Hình phẳng cơ bản; Ghép hình phẳng |
| 1 | 9 | `math-g1-b10` — Phép cộng trong phạm vi 10 | Phép cộng đến 10 (không nhớ/mượn) |
| 1 | 10 | `math-g1-b11` — Phép trừ trong phạm vi 10 | Phép trừ đến 10 (không nhớ/mượn) |
| 1 | 10 | `math-g1-b12` — Bảng cộng, bảng trừ trong phạm vi 10 | Bảng cộng trừ đến 10 |
| 1 | 11 | `math-g1-b13` — Luyện tập chung | Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10 |
| 1 | 12 | `math-g1-b14` — Khối lập phương, khối hộp chữ nhật | Hình khối cơ bản |
| 1 | 13 | `math-g1-b15` — Vị trí, định hướng trong không gian | Vị trí trong không gian |
| 1 | 14 | `math-g1-b16` — Luyện tập chung | Hình khối cơ bản; Vị trí trong không gian |
| 1 | 15 | `math-g1-b17` — Ôn tập các số trong phạm vi 10 | Số đến 10 |
| 1 | 16 | `math-g1-b18` — Ôn tập phép cộng, phép trừ trong phạm vi 10 | Bảng cộng trừ đến 10 |
| 1 | 17 | `math-g1-b19` — Ôn tập hình học | Hình phẳng cơ bản; Hình khối cơ bản; Vị trí trong không gian |
| 1 | 18 | `math-g1-b20` — Ôn tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10; Hình phẳng cơ bản; Ghép hình phẳng; Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10; Hình khối cơ bản; Vị trí trong không gian |
| 2 | 19 | `math-g1-b21` — Số có hai chữ số | Số đến 100 |
| 2 | 19 | `math-g1-b22` — So sánh số có hai chữ số | So sánh số đến 100 |
| 2 | 20 | `math-g1-b23` — Bảng các số từ 1 đến 100 | Thứ tự số đến 100 |
| 2 | 21 | `math-g1-b24` — Luyện tập chung | Số đến 100; So sánh số đến 100; Thứ tự số đến 100 |
| 2 | 22 | `math-g1-b25` — Dài hơn, ngắn hơn | So sánh độ dài |
| 2 | 23 | `math-g1-b26` — Đơn vị đo độ dài | Đo độ dài cm |
| 2 | 23 | `math-g1-b27` — Thực hành ước lượng và đo độ dài | Đo độ dài cm |
| 2 | 24 | `math-g1-b28` — Luyện tập chung | So sánh độ dài; Đo độ dài cm |
| 2 | 25 | `math-g1-b29` — Phép cộng số có hai chữ số với số có một chữ số | Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 26 | `math-g1-b30` — Phép cộng số có hai chữ số với số có hai chữ số | Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 27 | `math-g1-b31` — Phép trừ số có hai chữ số cho số có một chữ số | Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 27 | `math-g1-b32` — Phép trừ số có hai chữ số cho số có hai chữ số | Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 28 | `math-g1-b33` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 29 | `math-g1-b34` — Xem giờ đúng trên đồng hồ | Xem giờ đúng |
| 2 | 30 | `math-g1-b35` — Ngày trong tuần | Ngày trong tuần |
| 2 | 31 | `math-g1-b36` — Thực hành xem lịch và giờ | Xem giờ đúng; Ngày trong tuần |
| 2 | 31 | `math-g1-b37` — Luyện tập chung | Xem giờ đúng; Ngày trong tuần |
| 2 | 32 | `math-g1-b38` — Ôn tập các số và phép tính trong phạm vi 10 | Số đến 10; Bảng cộng trừ đến 10 |
| 2 | 33 | `math-g1-b39` — Ôn tập các số và phép tính trong phạm vi 100 | Số đến 100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 34 | `math-g1-b40` — Ôn tập hình học và đo lường | Hình phẳng cơ bản; Hình khối cơ bản; Đo độ dài cm; Xem giờ đúng; Ngày trong tuần |
| 2 | 35 | `math-g1-b41` — Ôn tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10; Hình phẳng cơ bản; Ghép hình phẳng; Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10; Hình khối cơ bản; Vị trí trong không gian; Số đến 100; So sánh số đến 100; Thứ tự số đến 100; So sánh độ dài; Đo độ dài cm; Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Xem giờ đúng; Ngày trong tuần |

#### Lớp 2

Nguồn mục lục: [https://loigiaihay.com/toan-lop-2-ket-noi-tri-thuc-voi-cuoc-song-c625.html](https://loigiaihay.com/toan-lop-2-ket-noi-tri-thuc-voi-cuoc-song-c625.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-g2-b01` — Ôn tập các số đến 100 | Số đến 100 |
| 1 | 1 | `math-g2-b02` — Tia số. Số liền trước, số liền sau | Thứ tự số đến 100 |
| 1 | 2 | `math-g2-b03` — Các thành phần của phép cộng, phép trừ | Thành phần phép cộng trừ |
| 1 | 2 | `math-g2-b04` — Hơn, kém nhau bao nhiêu | Chênh lệch |
| 1 | 3 | `math-g2-b05` — Ôn tập phép cộng, phép trừ (không nhớ) trong phạm vi 100 | Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 1 | 3 | `math-g2-b06` — Luyện tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 1 | 4 | `math-g2-b07` — Phép cộng (qua 10) trong phạm vi 20 | Phép cộng đến 20 (qua 10) |
| 1 | 4 | `math-g2-b08` — Bảng cộng (qua 10) | Phép cộng đến 20 (qua 10) |
| 1 | 5 | `math-g2-b09` — Bài toán về thêm, bớt một số đơn vị | Thêm bớt một số đơn vị |
| 1 | 5 | `math-g2-b10` — Luyện tập chung | Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị |
| 1 | 6 | `math-g2-b11` — Phép trừ (qua 10) trong phạm vi 20 | Phép trừ đến 20 (qua 10) |
| 1 | 6 | `math-g2-b12` — Bảng trừ (qua 10) | Phép trừ đến 20 (qua 10) |
| 1 | 7 | `math-g2-b13` — Bài toán về nhiều hơn, ít hơn một số đơn vị | Nhiều hơn ít hơn |
| 1 | 7 | `math-g2-b14` — Luyện tập chung | Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn |
| 1 | 8 | `math-g2-b15` — Ki-lô-gam | Ki-lô-gam |
| 1 | 8 | `math-g2-b16` — Lít | Lít |
| 1 | 9 | `math-g2-b17` — Thực hành và trải nghiệm với các đơn vị ki-lô-gam, lít | Ki-lô-gam; Lít |
| 1 | 9 | `math-g2-b18` — Luyện tập chung | Ki-lô-gam; Lít |
| 1 | 10 | `math-g2-b19` — Phép cộng (có nhớ) số có hai chữ số với số có một chữ số | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 10 | `math-g2-b20` — Phép cộng (có nhớ) số có hai chữ số với số có hai chữ số | Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 11 | `math-g2-b21` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 11 | `math-g2-b22` — Phép trừ (có nhớ) số có hai chữ số cho số có một chữ số | Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 12 | `math-g2-b23` — Phép trừ (có nhớ) số có hai chữ số cho số có hai chữ số | Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 12 | `math-g2-b24` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 13 | `math-g2-b25` — Điểm, đoạn thẳng, đường thẳng, đường cong, ba điểm thẳng hàng | Điểm và đường |
| 1 | 13 | `math-g2-b26` — Đường gấp khúc. Hình tứ giác | Đường gấp khúc và tứ giác |
| 1 | 14 | `math-g2-b27` — Thực hành gấp, cắt, ghép, xếp hình. Vẽ đoạn thẳng | Thực hành vẽ và ghép |
| 1 | 14 | `math-g2-b28` — Luyện tập chung | Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép |
| 1 | 15 | `math-g2-b29` — Ngày - giờ, giờ - phút | Ngày giờ và phút |
| 1 | 15 | `math-g2-b30` — Ngày - tháng | Ngày tháng |
| 1 | 16 | `math-g2-b31` — Thực hành và trải nghiệm xem đồng hồ, xem lịch | Ngày giờ và phút; Ngày tháng |
| 1 | 16 | `math-g2-b32` — Luyện tập chung | Ngày giờ và phút; Ngày tháng |
| 1 | 17 | `math-g2-b33` — Ôn tập phép cộng, phép trừ trong phạm vi 20, 100 | Phép cộng đến 20 (qua 10); Phép trừ đến 20 (qua 10); Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 17 | `math-g2-b34` — Ôn tập hình phẳng | Điểm và đường; Đường gấp khúc và tứ giác |
| 1 | 18 | `math-g2-b35` — Ôn tập đo lường | Ki-lô-gam; Lít; Ngày giờ và phút; Ngày tháng |
| 1 | 18 | `math-g2-b36` — Ôn tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn; Ki-lô-gam; Lít; Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép; Ngày giờ và phút; Ngày tháng |
| 2 | 19 | `math-g2-b37` — Phép nhân | Khái niệm phép nhân |
| 2 | 19 | `math-g2-b38` — Thừa số, tích | Thừa số và tích |
| 2 | 19 | `math-g2-b39` — Bảng nhân 2 | Bảng nhân 2 |
| 2 | 20 | `math-g2-b40` — Bảng nhân 5 | Bảng nhân 5 |
| 2 | 20 | `math-g2-b41` — Phép chia | Khái niệm phép chia |
| 2 | 21 | `math-g2-b42` — Số bị chia, số chia, thương | Số bị chia, số chia, thương |
| 2 | 21 | `math-g2-b43` — Bảng chia 2 | Bảng chia 2 |
| 2 | 22 | `math-g2-b44` — Bảng chia 5 | Bảng chia 5 |
| 2 | 22 | `math-g2-b45` — Luyện tập chung | Khái niệm phép nhân; Thừa số và tích; Bảng nhân 2; Bảng nhân 5; Khái niệm phép chia; Số bị chia, số chia, thương; Bảng chia 2; Bảng chia 5 |
| 2 | 22 | `math-g2-b46` — Khối trụ, khối cầu | Khối trụ và khối cầu |
| 2 | 23 | `math-g2-b47` — Luyện tập chung | Khối trụ và khối cầu |
| 2 | 23 | `math-g2-b48` — Đơn vị, chục, trăm, nghìn | Số đến 1000 |
| 2 | 24 | `math-g2-b49` — Các số tròn trăm, tròn chục | Số tròn trăm tròn chục |
| 2 | 24 | `math-g2-b50` — So sánh các số tròn trăm, tròn chục | So sánh số tròn |
| 2 | 25 | `math-g2-b51` — Số có ba chữ số | Số đến 1000 |
| 2 | 25 | `math-g2-b52` — Viết số thành tổng các trăm, chục, đơn vị | Cấu tạo số ba chữ số |
| 2 | 25 | `math-g2-b53` — So sánh các số có ba chữ số | So sánh số đến 1000 |
| 2 | 26 | `math-g2-b54` — Luyện tập chung | Số đến 1000; Số tròn trăm tròn chục; So sánh số tròn; Cấu tạo số ba chữ số; So sánh số đến 1000 |
| 2 | 26 | `math-g2-b55` — Đề-xi-mét. Mét. Ki-lô-mét | Độ dài dm, m, km |
| 2 | 27 | `math-g2-b56` — Giới thiệu tiền Việt Nam | Nhận biết tiền Việt Nam |
| 2 | 27 | `math-g2-b57` — Thực hành và trải nghiệm đo độ dài | Độ dài dm, m, km |
| 2 | 28 | `math-g2-b58` — Luyện tập chung | Độ dài dm, m, km; Nhận biết tiền Việt Nam |
| 2 | 28 | `math-g2-b59` — Phép cộng (không nhớ) trong phạm vi 1000 | Phép cộng đến 1000 (không nhớ/mượn) |
| 2 | 29 | `math-g2-b60` — Phép cộng (có nhớ) trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn) |
| 2 | 29 | `math-g2-b61` — Phép trừ (không nhớ) trong phạm vi 1000 | Phép trừ đến 1000 (không nhớ/mượn) |
| 2 | 29 | `math-g2-b62` — Phép trừ (có nhớ) trong phạm vi 1000 | Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 30 | `math-g2-b63` — Luyện tập chung | Phép cộng đến 1000 (không nhớ/mượn); Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (không nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 30 | `math-g2-b64` — Thu thập, phân loại, kiểm đếm số liệu | Kiểm đếm và phân loại |
| 2 | 31 | `math-g2-b65` — Biểu đồ tranh | Biểu đồ tranh |
| 2 | 31 | `math-g2-b66` — Chắc chắn, có thể, không thể | Khả năng xảy ra |
| 2 | 32 | `math-g2-b67` — Thực hành và trải nghiệm thu thập, phân loại, kiểm đếm số liệu | Kiểm đếm và phân loại |
| 2 | 32 | `math-g2-b68` — Ôn tập các số trong phạm vi 1000 | Số đến 1000; So sánh số đến 1000 |
| 2 | 32 | `math-g2-b69` — Ôn tập phép cộng, phép trừ trong phạm vi 100 | Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 2 | 33 | `math-g2-b70` — Ôn tập phép cộng, phép trừ trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 33 | `math-g2-b71` — Ôn tập phép nhân, phép chia | Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5 |
| 2 | 34 | `math-g2-b72` — Ôn tập về hình học | Điểm và đường; Đường gấp khúc và tứ giác; Khối trụ và khối cầu |
| 2 | 34 | `math-g2-b73` — Ôn tập đo lường | Ki-lô-gam; Lít; Độ dài dm, m, km; Ngày giờ và phút; Ngày tháng; Nhận biết tiền Việt Nam |
| 2 | 35 | `math-g2-b74` — Ôn tập kiểm đếm số liệu và lựa chọn khả năng | Kiểm đếm và phân loại; Biểu đồ tranh; Khả năng xảy ra |
| 2 | 35 | `math-g2-b75` — Ôn tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn; Ki-lô-gam; Lít; Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép; Ngày giờ và phút; Ngày tháng; Khái niệm phép nhân; Thừa số và tích; Bảng nhân 2; Bảng nhân 5; Khái niệm phép chia; Số bị chia, số chia, thương; Bảng chia 2; Bảng chia 5; Khối trụ và khối cầu; Số đến 1000; Số tròn trăm tròn chục; So sánh số tròn; Cấu tạo số ba chữ số; So sánh số đến 1000; Độ dài dm, m, km; Nhận biết tiền Việt Nam; Phép cộng đến 1000 (không nhớ/mượn); Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (không nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Kiểm đếm và phân loại; Biểu đồ tranh; Khả năng xảy ra |

#### Lớp 3

Nguồn mục lục: [https://www.thaytro.vn/sgk/toan-3](https://www.thaytro.vn/sgk/toan-3).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-g3-b01` — Ôn tập các số đến 1000 | Số đến 1000; So sánh số đến 1000 |
| 1 | 1 | `math-g3-b02` — Ôn tập phép cộng, phép trừ trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 1 | 1 | `math-g3-b03` — Tìm thành phần trong phép cộng, phép trừ | Tìm thành phần cộng trừ |
| 1 | 2 | `math-g3-b04` — Ôn tập bảng nhân 2; 5, bảng chia 2; 5 | Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5 |
| 1 | 2 | `math-g3-b05` — Bảng nhân 3, bảng chia 3 | Bảng nhân, chia 3 |
| 1 | 3 | `math-g3-b06` — Bảng nhân 4, bảng chia 4 | Bảng nhân, chia 4 |
| 1 | 3 | `math-g3-b07` — Ôn tập hình học và đo lường | Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít |
| 1 | 3 | `math-g3-b08` — Luyện tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít |
| 1 | 4 | `math-g3-b09` — Bảng nhân 6, bảng chia 6 | Bảng nhân, chia 6 |
| 1 | 4 | `math-g3-b10` — Bảng nhân 7, bảng chia 7 | Bảng nhân, chia 7 |
| 1 | 5 | `math-g3-b11` — Bảng nhân 8, bảng chia 8 | Bảng nhân, chia 8 |
| 1 | 5 | `math-g3-b12` — Bảng nhân 9, bảng chia 9 | Bảng nhân, chia 9 |
| 1 | 5 | `math-g3-b13` — Tìm thành phần trong phép nhân, phép chia | Tìm thành phần nhân chia |
| 1 | 6 | `math-g3-b14` — Một phần mấy | Một phần mấy |
| 1 | 6 | `math-g3-b15` — Luyện tập chung | Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy |
| 1 | 7 | `math-g3-b16` — Điểm ở giữa, trung điểm của đoạn thẳng | Điểm giữa và trung điểm |
| 1 | 7 | `math-g3-b17` — Hình tròn. Tâm, bán kính, đường kính của hình tròn | Tâm, bán kính, đường kính |
| 1 | 7 | `math-g3-b18` — Góc, góc vuông, góc không vuông | Góc vuông và không vuông |
| 1 | 8 | `math-g3-b19` — Hình tam giác, hình tứ giác. Hình chữ nhật, hình vuông | Đặc điểm hình phẳng |
| 1 | 8 | `math-g3-b20` — Thực hành vẽ góc vuông, vẽ đường tròn, hình vuông, hình chữ nhật và vẽ trang trí | Vẽ hình và góc |
| 1 | 9 | `math-g3-b21` — Khối lập phương, khối hộp chữ nhật | Đặc điểm khối hộp |
| 1 | 9 | `math-g3-b22` — Luyện tập chung | Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp |
| 1 | 10 | `math-g3-b23` — Nhân số có hai chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100 |
| 1 | 10 | `math-g3-b24` — Gấp một số lên một số lần | Gấp một số lên nhiều lần |
| 1 | 10 | `math-g3-b25` — Phép chia hết, phép chia có dư | Chia hết và chia có dư |
| 1 | 11 | `math-g3-b26` — Chia số có hai chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 100 |
| 1 | 11 | `math-g3-b27` — Giảm một số đi một số lần | Giảm một số đi nhiều lần |
| 1 | 12 | `math-g3-b28` — Bài toán giải bằng hai bước tính | Bài toán hai bước |
| 1 | 12 | `math-g3-b29` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước |
| 1 | 12 | `math-g3-b30` — Mi-li-mét | Mi-li-mét |
| 1 | 13 | `math-g3-b31` — Gam | Gam |
| 1 | 13 | `math-g3-b32` — Mi-li-lít | Mi-li-lít |
| 1 | 14 | `math-g3-b33` — Nhiệt độ. Đơn vị đo nhiệt độ | Nhiệt độ |
| 1 | 14 | `math-g3-b34` — Thực hành và trải nghiệm với các đơn vị mi-li-mét, gam, mi-li-lít, độ C | Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 14 | `math-g3-b35` — Luyện tập chung | Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 15 | `math-g3-b36` — Nhân số có ba chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 15 | `math-g3-b37` — Chia số có ba chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 16 | `math-g3-b38` — Biểu thức số. Tính giá trị của biểu thức số | Giá trị biểu thức |
| 1 | 16 | `math-g3-b39` — So sánh số lớn gấp mấy lần số bé | So sánh gấp mấy lần |
| 1 | 16 | `math-g3-b40` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần |
| 1 | 17 | `math-g3-b41` — Ôn tập phép nhân, phép chia trong phạm vi 100, 1000 | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 17 | `math-g3-b42` — Ôn tập biểu thức số | Giá trị biểu thức |
| 1 | 18 | `math-g3-b43` — Ôn tập hình học và đo lường | Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Đặc điểm khối hộp; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 18 | `math-g3-b44` — Ôn tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít; Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy; Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần |
| 2 | 19 | `math-g3-b45` — Các số có bốn chữ số. Số 10 000 | Số đến 10000 |
| 2 | 19 | `math-g3-b46` — So sánh các số trong phạm vi 10 000 | So sánh số đến 10000 |
| 2 | 19 | `math-g3-b47` — Làm quen với chữ số La Mã | Chữ số La Mã |
| 2 | 20 | `math-g3-b48` — Làm tròn số đến hàng chục, hàng trăm | Làm tròn đến chục trăm |
| 2 | 20 | `math-g3-b49` — Luyện tập chung | Số đến 10000; So sánh số đến 10000; Chữ số La Mã; Làm tròn đến chục trăm |
| 2 | 21 | `math-g3-b50` — Chu vi hình tam giác, hình tứ giác, hình chữ nhật, hình vuông | Chu vi hình phẳng |
| 2 | 21 | `math-g3-b51` — Diện tích của một hình. Xăng-ti-mét vuông | Diện tích và cm vuông |
| 2 | 22 | `math-g3-b52` — Diện tích hình chữ nhật, diện tích hình vuông | Diện tích hình chữ nhật vuông |
| 2 | 22 | `math-g3-b53` — Luyện tập chung | Chu vi hình phẳng; Diện tích và cm vuông; Diện tích hình chữ nhật vuông |
| 2 | 23 | `math-g3-b54` — Phép cộng trong phạm vi 10 000 | Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 23 | `math-g3-b55` — Phép trừ trong phạm vi 10 000 | Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 24 | `math-g3-b56` — Nhân số có bốn chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 24 | `math-g3-b57` — Chia số có bốn chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 24 | `math-g3-b58` — Luyện tập chung | Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 25 | `math-g3-b59` — Các số có năm chữ số. Số 100 000 | Số đến 100000 |
| 2 | 25 | `math-g3-b60` — So sánh các số trong phạm vi 100 000 | So sánh số đến 100000 |
| 2 | 26 | `math-g3-b61` — Làm tròn số đến hàng nghìn, hàng chục nghìn | Làm tròn đến nghìn |
| 2 | 26 | `math-g3-b62` — Luyện tập chung | Số đến 100000; So sánh số đến 100000; Làm tròn đến nghìn |
| 2 | 27 | `math-g3-b63` — Phép cộng trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 27 | `math-g3-b64` — Phép trừ trong phạm vi 100 000 | Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 28 | `math-g3-b65` — Luyện tập chung | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 28 | `math-g3-b66` — Xem đồng hồ. Tháng - năm | Xem đồng hồ; Tháng năm |
| 2 | 29 | `math-g3-b67` — Thực hành xem đồng hồ, xem lịch | Xem đồng hồ; Tháng năm |
| 2 | 29 | `math-g3-b68` — Tiền Việt Nam | Tiền Việt Nam |
| 2 | 30 | `math-g3-b69` — Luyện tập chung | Xem đồng hồ; Tháng năm; Tiền Việt Nam |
| 2 | 30 | `math-g3-b70` — Nhân số có năm chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 30 | `math-g3-b71` — Chia số có năm chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 31 | `math-g3-b72` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 31 | `math-g3-b73` — Thu thập, phân loại, ghi chép số liệu. Bảng số liệu | Bảng số liệu |
| 2 | 32 | `math-g3-b74` — Khả năng xảy ra của một sự kiện | Khả năng sự kiện |
| 2 | 32 | `math-g3-b75` — Thực hành và trải nghiệm thu thập, phân loại, ghi chép số liệu, đọc bảng số liệu | Bảng số liệu |
| 2 | 33 | `math-g3-b76` — Ôn tập các số trong phạm vi 10 000, 100 000 | Số đến 10000; Số đến 100000; So sánh số đến 100000 |
| 2 | 33 | `math-g3-b77` — Ôn tập phép cộng, phép trừ trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 34 | `math-g3-b78` — Ôn tập phép nhân, phép chia trong phạm vi 100 000 | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 34 | `math-g3-b79` — Ôn tập hình học và đo lường | Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Xem đồng hồ; Tháng năm; Mi-li-mét; Gam; Mi-li-lít |
| 2 | 35 | `math-g3-b80` — Ôn tập bảng số liệu, khả năng xảy ra của một sự kiện | Bảng số liệu; Khả năng sự kiện |
| 2 | 35 | `math-g3-b81` — Ôn tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít; Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy; Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần; Số đến 10000; So sánh số đến 10000; Chữ số La Mã; Làm tròn đến chục trăm; Chu vi hình phẳng; Diện tích và cm vuông; Diện tích hình chữ nhật vuông; Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000; Số đến 100000; So sánh số đến 100000; Làm tròn đến nghìn; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Xem đồng hồ; Tháng năm; Tiền Việt Nam; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Bảng số liệu; Khả năng sự kiện |

#### Lớp 4

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-4-ket-noi-tri-thuc-c1398.html](https://loigiaihay.com/sgk-toan-4-ket-noi-tri-thuc-c1398.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-g4-b01` — Ôn tập các số đến 100 000 | Số đến 100000; So sánh số đến 100000 |
| 1 | 1 | `math-g4-b02` — Ôn tập các phép tính trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 1 | 1 | `math-g4-b03` — Số chẵn, số lẻ | Số chẵn lẻ |
| 1 | 2 | `math-g4-b04` — Biểu thức chứa chữ | Biểu thức chứa chữ |
| 1 | 2 | `math-g4-b05` — Giải bài toán có ba bước tính | Bài toán ba bước |
| 1 | 3 | `math-g4-b06` — Luyện tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước |
| 1 | 3 | `math-g4-b07` — Đo góc, đơn vị đo góc | Đo góc |
| 1 | 4 | `math-g4-b08` — Góc nhọn, góc tù, góc bẹt | Góc nhọn tù bẹt |
| 1 | 4 | `math-g4-b09` — Luyện tập chung | Đo góc; Góc nhọn tù bẹt |
| 1 | 5 | `math-g4-b10` — Số có sáu chữ số. Số 1 000 000 | Số đến 1000000 |
| 1 | 5 | `math-g4-b11` — Hàng và lớp | Hàng và lớp |
| 1 | 6 | `math-g4-b12` — Các số trong phạm vi lớp triệu | Số đến 999999999 |
| 1 | 6 | `math-g4-b13` — Làm tròn số đến hàng trăm nghìn | Làm tròn đến trăm nghìn |
| 1 | 7 | `math-g4-b14` — So sánh các số có nhiều chữ số | So sánh số đến 999999999 |
| 1 | 7 | `math-g4-b15` — Làm quen với dãy số tự nhiên | Dãy số tự nhiên |
| 1 | 8 | `math-g4-b16` — Luyện tập chung | Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên |
| 1 | 8 | `math-g4-b17` — Yến, tạ, tấn | Yến tạ tấn |
| 1 | 9 | `math-g4-b18` — Đề-xi-mét vuông, mét vuông, mi-li-mét vuông | Đơn vị diện tích |
| 1 | 9 | `math-g4-b19` — Giây, thế kỉ | Giây và thế kỉ |
| 1 | 10 | `math-g4-b20` — Thực hành và trải nghiệm sử dụng một số đơn vị đo đại lượng | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 10 | `math-g4-b21` — Luyện tập chung | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 11 | `math-g4-b22` — Phép cộng các số có nhiều chữ số | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài) |
| 1 | 11 | `math-g4-b23` — Phép trừ các số có nhiều chữ số | Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài) |
| 1 | 12 | `math-g4-b24` — Tính chất giao hoán và kết hợp của phép cộng | Tính chất phép cộng |
| 1 | 12 | `math-g4-b25` — Tìm hai số biết tổng và hiệu của hai số đó | Tổng và hiệu |
| 1 | 13 | `math-g4-b26` — Luyện tập chung | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu |
| 1 | 13 | `math-g4-b27` — Hai đường thẳng vuông góc | Vuông góc |
| 1 | 14 | `math-g4-b28` — Thực hành và trải nghiệm vẽ hai đường thẳng vuông góc | Vuông góc |
| 1 | 14 | `math-g4-b29` — Hai đường thẳng song song | Song song |
| 1 | 15 | `math-g4-b30` — Thực hành và trải nghiệm vẽ hai đường thẳng song song | Song song |
| 1 | 15 | `math-g4-b31` — Hình bình hành, hình thoi | Hình bình hành và hình thoi |
| 1 | 16 | `math-g4-b32` — Luyện tập chung | Vuông góc; Song song; Hình bình hành và hình thoi |
| 1 | 16 | `math-g4-b33` — Ôn tập các số đến lớp triệu | Số đến 999999999; So sánh số đến 999999999 |
| 1 | 17 | `math-g4-b34` — Ôn tập phép cộng, phép trừ | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tổng và hiệu |
| 1 | 17 | `math-g4-b35` — Ôn tập hình học | Đo góc; Góc nhọn tù bẹt; Vuông góc; Song song; Hình bình hành và hình thoi |
| 1 | 18 | `math-g4-b36` — Ôn tập đo lường | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 18 | `math-g4-b37` — Ôn tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước; Đo góc; Góc nhọn tù bẹt; Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên; Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu; Vuông góc; Song song; Hình bình hành và hình thoi |
| 2 | 19 | `math-g4-b38` — Nhân với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 19 | `math-g4-b39` — Chia cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 19 | `math-g4-b40` — Tính chất giao hoán và kết hợp của phép nhân | Tính chất phép nhân |
| 2 | 20 | `math-g4-b41` — Nhân, chia với 10, 100, 1 000,... | Nhân chia với lũy thừa 10 |
| 2 | 20 | `math-g4-b42` — Tính chất phân phối của phép nhân đối với phép cộng | Phân phối phép nhân với cộng |
| 2 | 21 | `math-g4-b43` — Nhân với số có hai chữ số | Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 21 | `math-g4-b44` — Chia cho số có hai chữ số | Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 22 | `math-g4-b45` — Thực hành và trải nghiệm ước lượng trong tính toán | Ước lượng tính toán |
| 2 | 22 | `math-g4-b46` — Tìm số trung bình cộng | Trung bình cộng |
| 2 | 23 | `math-g4-b47` — Bài toán liên quan đến rút về đơn vị | Rút về đơn vị |
| 2 | 23 | `math-g4-b48` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999; Tính chất phép nhân; Nhân chia với lũy thừa 10; Phân phối phép nhân với cộng; Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Ước lượng tính toán; Trung bình cộng; Rút về đơn vị |
| 2 | 24 | `math-g4-b49` — Dãy số liệu thống kê | Dãy số liệu |
| 2 | 24 | `math-g4-b50` — Biểu đồ cột | Biểu đồ cột |
| 2 | 25 | `math-g4-b51` — Số lần xuất hiện của một sự kiện | Số lần xuất hiện |
| 2 | 25 | `math-g4-b52` — Luyện tập chung | Dãy số liệu; Biểu đồ cột; Số lần xuất hiện |
| 2 | 26 | `math-g4-b53` — Khái niệm phân số | Khái niệm phân số |
| 2 | 26 | `math-g4-b54` — Phân số và phép chia số tự nhiên | Phân số và phép chia |
| 2 | 27 | `math-g4-b55` — Tính chất cơ bản của phân số | Phân số bằng nhau |
| 2 | 27 | `math-g4-b56` — Rút gọn phân số | Rút gọn phân số |
| 2 | 27 | `math-g4-b57` — Quy đồng mẫu số các phân số | Quy đồng mẫu số |
| 2 | 28 | `math-g4-b58` — So sánh phân số | So sánh phân số |
| 2 | 28 | `math-g4-b59` — Luyện tập chung | Khái niệm phân số; Phân số và phép chia; Phân số bằng nhau; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số |
| 2 | 29 | `math-g4-b60` — Phép cộng phân số | Cộng phân số |
| 2 | 29 | `math-g4-b61` — Phép trừ phân số | Trừ phân số |
| 2 | 30 | `math-g4-b62` — Luyện tập chung | Cộng phân số; Trừ phân số |
| 2 | 30 | `math-g4-b63` — Phép nhân phân số | Nhân phân số |
| 2 | 31 | `math-g4-b64` — Phép chia phân số | Chia phân số |
| 2 | 31 | `math-g4-b65` — Tìm phân số của một số | Tìm phân số của một số |
| 2 | 32 | `math-g4-b66` — Luyện tập chung | Nhân phân số; Chia phân số; Tìm phân số của một số |
| 2 | 32 | `math-g4-b67` — Ôn tập số tự nhiên | Số đến 999999999; So sánh số đến 999999999 |
| 2 | 33 | `math-g4-b68` — Ôn tập phép tính với số tự nhiên | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 33 | `math-g4-b69` — Ôn tập phân số | Khái niệm phân số; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số |
| 2 | 34 | `math-g4-b70` — Ôn tập phép tính với phân số | Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Tìm phân số của một số |
| 2 | 34 | `math-g4-b71` — Ôn tập hình học và đo lường | Góc nhọn tù bẹt; Hình bình hành và hình thoi; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 2 | 35 | `math-g4-b72` — Ôn tập một số yếu tố thống kê và xác suất | Dãy số liệu; Biểu đồ cột; Số lần xuất hiện |
| 2 | 35 | `math-g4-b73` — Ôn tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước; Đo góc; Góc nhọn tù bẹt; Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên; Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu; Vuông góc; Song song; Hình bình hành và hình thoi; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999; Tính chất phép nhân; Nhân chia với lũy thừa 10; Phân phối phép nhân với cộng; Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Ước lượng tính toán; Trung bình cộng; Rút về đơn vị; Dãy số liệu; Biểu đồ cột; Số lần xuất hiện; Khái niệm phân số; Phân số và phép chia; Phân số bằng nhau; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Tìm phân số của một số |

#### Lớp 5

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-5-ket-noi-tri-thuc-c1728.html](https://loigiaihay.com/sgk-toan-5-ket-noi-tri-thuc-c1728.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-g5-b01` — Ôn tập các số tự nhiên | Số đến 999999999; So sánh số đến 999999999 |
| 1 | 1 | `math-g5-b02` — Ôn tập các phép tính với số tự nhiên | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 1 | 2 | `math-g5-b03` — Ôn tập phân số | Khái niệm phân số; Rút gọn phân số; So sánh phân số |
| 1 | 2 | `math-g5-b04` — Phân số thập phân | Phân số thập phân |
| 1 | 3 | `math-g5-b05` — Ôn tập các phép tính với phân số | Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số |
| 1 | 3 | `math-g5-b06` — Cộng, trừ hai phân số khác mẫu số | Cộng phân số; Trừ phân số |
| 1 | 4 | `math-g5-b07` — Hỗn số | Hỗn số |
| 1 | 4 | `math-g5-b08` — Ôn tập hình học và đo lường | Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 1 | 5 | `math-g5-b09` — Luyện tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 1 | 5 | `math-g5-b10` — Khái niệm số thập phân | Số thập phân |
| 1 | 6 | `math-g5-b11` — So sánh các số thập phân | So sánh số thập phân |
| 1 | 6 | `math-g5-b12` — Viết số đo đại lượng dưới dạng số thập phân | Số đo dạng thập phân |
| 1 | 7 | `math-g5-b13` — Làm tròn số thập phân | Làm tròn số thập phân |
| 1 | 7 | `math-g5-b14` — Luyện tập chung | Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân |
| 1 | 8 | `math-g5-b15` — Ki-lô-mét vuông. Héc-ta | km² và héc-ta |
| 1 | 8 | `math-g5-b16` — Các đơn vị đo diện tích | Đổi đơn vị diện tích |
| 1 | 9 | `math-g5-b17` — Thực hành và trải nghiệm với một số đơn vị đo đại lượng | Đổi đơn vị diện tích; Số đo dạng thập phân |
| 1 | 9 | `math-g5-b18` — Luyện tập chung | km² và héc-ta; Đổi đơn vị diện tích; Số đo dạng thập phân |
| 1 | 10 | `math-g5-b19` — Phép cộng số thập phân | Cộng số thập phân |
| 1 | 10 | `math-g5-b20` — Phép trừ số thập phân | Trừ số thập phân |
| 1 | 11 | `math-g5-b21` — Phép nhân số thập phân | Nhân số thập phân |
| 1 | 11 | `math-g5-b22` — Phép chia số thập phân | Chia số thập phân |
| 1 | 12 | `math-g5-b23` — Nhân, chia số thập phân với 10; 100; 1 000;... hoặc với 0,1; 0,01; 0,001;... | Nhân chia với 10 và 0,1 |
| 1 | 12 | `math-g5-b24` — Luyện tập chung | Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1 |
| 1 | 13 | `math-g5-b25` — Hình tam giác. Diện tích hình tam giác | Diện tích tam giác |
| 1 | 13 | `math-g5-b26` — Hình thang. Diện tích hình thang | Diện tích hình thang |
| 1 | 14 | `math-g5-b27` — Đường tròn. Chu vi và diện tích hình tròn | Chu vi và diện tích hình tròn |
| 1 | 14 | `math-g5-b28` — Thực hành và trải nghiệm đo, vẽ, lắp ghép, tạo hình | Thực hành hình phẳng |
| 1 | 15 | `math-g5-b29` — Luyện tập chung | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng |
| 1 | 15 | `math-g5-b30` — Ôn tập số thập phân | Số thập phân; So sánh số thập phân; Làm tròn số thập phân |
| 1 | 16 | `math-g5-b31` — Ôn tập các phép tính với số thập phân | Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân |
| 1 | 16 | `math-g5-b32` — Ôn tập một số hình phẳng | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn |
| 1 | 17 | `math-g5-b33` — Ôn tập diện tích, chu vi một số hình phẳng | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Diện tích hình chữ nhật vuông |
| 1 | 17 | `math-g5-b34` — Ôn tập đo lường | Số đo dạng thập phân; Đổi đơn vị diện tích; km² và héc-ta |
| 1 | 18 | `math-g5-b35` — Ôn tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ; Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân; km² và héc-ta; Đổi đơn vị diện tích; Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1; Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng |
| 2 | 19 | `math-g5-b36` — Tỉ số. Tỉ số phần trăm | Tỉ số và phần trăm |
| 2 | 19 | `math-g5-b37` — Tỉ lệ bản đồ và ứng dụng | Tỉ lệ bản đồ |
| 2 | 19 | `math-g5-b38` — Tìm hai số khi biết tổng và tỉ số của hai số đó | Tổng và tỉ số |
| 2 | 20 | `math-g5-b39` — Tìm hai số khi biết hiệu và tỉ số của hai số đó | Hiệu và tỉ số |
| 2 | 20 | `math-g5-b40` — Tìm tỉ số phần trăm của hai số | Tìm tỉ số phần trăm |
| 2 | 21 | `math-g5-b41` — Tìm giá trị phần trăm của một số | Tìm giá trị phần trăm |
| 2 | 21 | `math-g5-b42` — Máy tính cầm tay | Máy tính cầm tay |
| 2 | 21 | `math-g5-b43` — Thực hành và trải nghiệm sử dụng máy tính cầm tay | Máy tính cầm tay |
| 2 | 22 | `math-g5-b44` — Luyện tập chung | Tỉ số và phần trăm; Tỉ lệ bản đồ; Tổng và tỉ số; Hiệu và tỉ số; Tìm tỉ số phần trăm; Tìm giá trị phần trăm; Máy tính cầm tay |
| 2 | 22 | `math-g5-b45` — Thể tích của một hình | Khái niệm thể tích |
| 2 | 23 | `math-g5-b46` — Xăng-ti-mét khối. Đề-xi-mét khối | cm khối và dm khối |
| 2 | 23 | `math-g5-b47` — Mét khối | Mét khối |
| 2 | 24 | `math-g5-b48` — Luyện tập chung | Khái niệm thể tích; cm khối và dm khối; Mét khối |
| 2 | 24 | `math-g5-b49` — Hình khai triển của hình lập phương, hình hộp chữ nhật và hình trụ | Hình khai triển |
| 2 | 24 | `math-g5-b50` — Diện tích xung quanh và diện tích toàn phần của hình hộp chữ nhật | Diện tích hộp chữ nhật |
| 2 | 25 | `math-g5-b51` — Diện tích xung quanh và diện tích toàn phần của hình lập phương | Diện tích lập phương |
| 2 | 25 | `math-g5-b52` — Thể tích của hình hộp chữ nhật | Thể tích hộp chữ nhật |
| 2 | 26 | `math-g5-b53` — Thể tích của hình lập phương | Thể tích lập phương |
| 2 | 26 | `math-g5-b54` — Thực hành tính toán và ước lượng thể tích một số hình khối | Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 27 | `math-g5-b55` — Luyện tập chung | Hình khai triển; Diện tích hộp chữ nhật; Diện tích lập phương; Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 27 | `math-g5-b56` — Các đơn vị đo thời gian | Đơn vị thời gian |
| 2 | 27 | `math-g5-b57` — Cộng trừ số đo thời gian | Cộng trừ số đo thời gian |
| 2 | 28 | `math-g5-b58` — Nhân chia số đo thời gian với một số | Nhân chia thời gian |
| 2 | 28 | `math-g5-b59` — Vận tốc của một chuyển động đều | Vận tốc đều |
| 2 | 29 | `math-g5-b60` — Quãng đường, thời gian của một chuyển động đều | Quãng đường và thời gian |
| 2 | 29 | `math-g5-b61` — Thực hành tính toán và ước lượng về vận tốc, quãng đường, thời gian trong chuyển động đều | Vận tốc đều; Quãng đường và thời gian |
| 2 | 30 | `math-g5-b62` — Luyện tập chung | Đơn vị thời gian; Cộng trừ số đo thời gian; Nhân chia thời gian; Vận tốc đều; Quãng đường và thời gian |
| 2 | 30 | `math-g5-b63` — Thu thập, phân loại, sắp xếp các số liệu | Thu thập và phân tích số liệu |
| 2 | 30 | `math-g5-b64` — Biểu đồ hình quạt tròn | Biểu đồ quạt tròn |
| 2 | 31 | `math-g5-b65` — Tỉ số của số lần lặp lại một sự kiện so với tổng số lần thực hiện | Tỉ số số lần lặp |
| 2 | 31 | `math-g5-b66` — Thực hành và trải nghiệm thu thập, phân tích, biểu diễn các số liệu thống kê | Thu thập và phân tích số liệu; Biểu đồ quạt tròn |
| 2 | 32 | `math-g5-b67` — Luyện tập chung | Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |
| 2 | 32 | `math-g5-b68` — Ôn tập số tự nhiên, phân số, số thập phân | Số đến 999999999; Khái niệm phân số; Số thập phân |
| 2 | 33 | `math-g5-b69` — Ôn tập các phép tính với số tự nhiên, phân số, số thập phân | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Cộng phân số; Trừ phân số; Nhân số thập phân; Chia số thập phân |
| 2 | 33 | `math-g5-b70` — Ôn tập tỉ số, tỉ số phần trăm | Tỉ số và phần trăm; Tìm tỉ số phần trăm; Tìm giá trị phần trăm |
| 2 | 33 | `math-g5-b71` — Ôn tập hình học | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 34 | `math-g5-b72` — Ôn tập đo lường | Đổi đơn vị diện tích; cm khối và dm khối; Mét khối; Đơn vị thời gian |
| 2 | 34 | `math-g5-b73` — Ôn tập toán chuyển động đều | Vận tốc đều; Quãng đường và thời gian |
| 2 | 35 | `math-g5-b74` — Ôn tập một số yếu tố thống kê và xác suất | Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |
| 2 | 35 | `math-g5-b75` — Ôn tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ; Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân; km² và héc-ta; Đổi đơn vị diện tích; Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1; Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng; Tỉ số và phần trăm; Tỉ lệ bản đồ; Tổng và tỉ số; Hiệu và tỉ số; Tìm tỉ số phần trăm; Tìm giá trị phần trăm; Máy tính cầm tay; Khái niệm thể tích; cm khối và dm khối; Mét khối; Hình khai triển; Diện tích hộp chữ nhật; Diện tích lập phương; Thể tích hộp chữ nhật; Thể tích lập phương; Đơn vị thời gian; Cộng trừ số đo thời gian; Nhân chia thời gian; Vận tốc đều; Quãng đường và thời gian; Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |

### Môn 1 – Tiếng Anh

#### Lớp 1

Nguồn mục lục: [https://khaitri.hious.io.vn/tieng-anh-pho-thong](https://khaitri.hious.io.vn/tieng-anh-pho-thong).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `en-g1-u01` — In the school playground | Sân trường |
| 1 | 3 | `en-g1-u02` — In the dining room | Phòng ăn |
| 1 | 5 | `en-g1-u03` — At the street market | Chợ |
| 1 | 7 | `en-g1-u04` — In the bedroom | Phòng ngủ |
| 1 | 9 | `en-g1-u05` — At the fish and chip shop | Cửa hàng đồ ăn |
| 1 | 11 | `en-g1-u06` — In the classroom | Lớp học |
| 1 | 13 | `en-g1-u07` — In the garden | Khu vườn |
| 1 | 15 | `en-g1-u08` — In the park | Công viên |
| 2 | 19 | `en-g1-u09` — In the shop | Cửa hàng |
| 2 | 21 | `en-g1-u10` — At the zoo | Sở thú |
| 2 | 23 | `en-g1-u11` — At the bus stop | Bến xe buýt |
| 2 | 25 | `en-g1-u12` — At the lake | Hồ nước |
| 2 | 27 | `en-g1-u13` — In the school canteen | Căng tin |
| 2 | 29 | `en-g1-u14` — In the toy shop | Cửa hàng đồ chơi |
| 2 | 31 | `en-g1-u15` — At the football match | Trận bóng đá |
| 2 | 33 | `en-g1-u16` — At home | Ở nhà |

#### Lớp 2

Nguồn mục lục: [https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-2](https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-2).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `en-g2-u01` — At my birthday party | Sinh nhật |
| 1 | 3 | `en-g2-u02` — In the backyard | Sân sau |
| 1 | 5 | `en-g2-u03` — At the seaside | Bờ biển |
| 1 | 7 | `en-g2-u04` — In the countryside | Nông thôn |
| 1 | 9 | `en-g2-u05` — In the classroom | Lớp học |
| 1 | 11 | `en-g2-u06` — On the farm | Trang trại |
| 1 | 13 | `en-g2-u07` — In the kitchen | Bếp |
| 1 | 15 | `en-g2-u08` — In the village | Làng quê |
| 2 | 19 | `en-g2-u09` — In the grocery store | Cửa hàng tạp hóa |
| 2 | 21 | `en-g2-u10` — At the zoo | Sở thú |
| 2 | 23 | `en-g2-u11` — In the playground | Sân chơi |
| 2 | 25 | `en-g2-u12` — At the café | Quán giải khát |
| 2 | 27 | `en-g2-u13` — In the maths class | Giờ Toán |
| 2 | 29 | `en-g2-u14` — At home | Gia đình |
| 2 | 31 | `en-g2-u15` — In the clothes shop | Cửa hàng quần áo |
| 2 | 33 | `en-g2-u16` — At the campsite | Khu cắm trại |

#### Lớp 3

Nguồn mục lục: [https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-3](https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-3).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `en-g3-u01` — Hello | Chào hỏi |
| 1 | 2 | `en-g3-u02` — Our names | Tên và tuổi |
| 1 | 4 | `en-g3-u03` — Our friends | Bạn bè |
| 1 | 5 | `en-g3-u04` — Our bodies | Cơ thể |
| 1 | 7 | `en-g3-u05` — My hobbies | Sở thích |
| 1 | 9 | `en-g3-u06` — Our school | Trường học |
| 1 | 10 | `en-g3-u07` — Classroom instructions | Hiệu lệnh lớp học |
| 1 | 12 | `en-g3-u08` — My school things | Đồ dùng học tập |
| 1 | 14 | `en-g3-u09` — Colours | Màu sắc |
| 1 | 15 | `en-g3-u10` — Break time activities | Giờ ra chơi |
| 2 | 19 | `en-g3-u11` — My family | Gia đình |
| 2 | 20 | `en-g3-u12` — Jobs | Nghề nghiệp |
| 2 | 22 | `en-g3-u13` — My house | Ngôi nhà |
| 2 | 23 | `en-g3-u14` — My bedroom | Phòng ngủ |
| 2 | 25 | `en-g3-u15` — At the dining table | Bữa ăn |
| 2 | 27 | `en-g3-u16` — My pets | Thú cưng |
| 2 | 28 | `en-g3-u17` — Our toys | Đồ chơi |
| 2 | 30 | `en-g3-u18` — Playing and doing | Hoạt động đang diễn ra |
| 2 | 32 | `en-g3-u19` — Outdoor activities | Ngoài trời |
| 2 | 33 | `en-g3-u20` — At the zoo | Động vật sở thú |

#### Lớp 4

Nguồn mục lục: [https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-4](https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-4).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `en-g4-u01` — My friends | Bạn bè và quốc gia |
| 1 | 2 | `en-g4-u02` — Time and daily routines | Giờ và sinh hoạt |
| 1 | 4 | `en-g4-u03` — My week | Ngày trong tuần |
| 1 | 5 | `en-g4-u04` — My birthday party | Sinh nhật |
| 1 | 7 | `en-g4-u05` — Things we can do | Khả năng |
| 1 | 9 | `en-g4-u06` — Our school facilities | Cơ sở vật chất trường |
| 1 | 10 | `en-g4-u07` — Our timetables | Thời khóa biểu |
| 1 | 12 | `en-g4-u08` — My favourite subjects | Môn học yêu thích |
| 1 | 14 | `en-g4-u09` — Our sports day | Ngày hội thể thao |
| 1 | 15 | `en-g4-u10` — Our summer holidays | Kì nghỉ hè |
| 2 | 19 | `en-g4-u11` — My home | Nơi ở |
| 2 | 20 | `en-g4-u12` — Jobs | Nghề nghiệp |
| 2 | 22 | `en-g4-u13` — Appearance | Ngoại hình |
| 2 | 23 | `en-g4-u14` — Daily activities | Hoạt động hằng ngày |
| 2 | 25 | `en-g4-u15` — My family's weekend | Cuối tuần |
| 2 | 27 | `en-g4-u16` — Weather | Thời tiết |
| 2 | 28 | `en-g4-u17` — In the city | Trong thành phố |
| 2 | 30 | `en-g4-u18` — At the shopping centre | Mua sắm |
| 2 | 32 | `en-g4-u19` — The animal world | Thế giới động vật |
| 2 | 33 | `en-g4-u20` — At summer camp | Trại hè |

#### Lớp 5

Nguồn mục lục: [https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-5](https://khaitri.hious.io.vn/tieng-anh-pho-thong/lop-5).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `en-g5-u01` — All about me! | Giới thiệu bản thân |
| 1 | 2 | `en-g5-u02` — Our homes | Nhà ở |
| 1 | 4 | `en-g5-u03` — My foreign friends | Bạn quốc tế |
| 1 | 5 | `en-g5-u04` — Our free-time activities | Thời gian rảnh |
| 1 | 7 | `en-g5-u05` — My future job | Nghề tương lai |
| 1 | 9 | `en-g5-u06` — Our school rooms | Các phòng ở trường |
| 1 | 10 | `en-g5-u07` — Our favourite school activities | Hoạt động ở trường |
| 1 | 12 | `en-g5-u08` — In our classroom | Trong lớp học |
| 1 | 14 | `en-g5-u09` — Our outdoor activities | Ngoài trời |
| 1 | 15 | `en-g5-u10` — Our school trip | Chuyến đi của trường |
| 2 | 19 | `en-g5-u11` — Family time | Gia đình |
| 2 | 20 | `en-g5-u12` — Our Tet holiday | Tết |
| 2 | 22 | `en-g5-u13` — Our special days | Ngày đặc biệt |
| 2 | 23 | `en-g5-u14` — Staying healthy | Giữ sức khỏe |
| 2 | 25 | `en-g5-u15` — Our health | Sức khỏe |
| 2 | 27 | `en-g5-u16` — Seasons and the weather | Mùa và thời tiết |
| 2 | 28 | `en-g5-u17` — Stories for children | Truyện thiếu nhi |
| 2 | 30 | `en-g5-u18` — Means of transport | Phương tiện |
| 2 | 32 | `en-g5-u19` — Places of interest | Địa điểm tham quan |
| 2 | 33 | `en-g5-u20` — Our summer holidays | Kì nghỉ hè |

### Môn 2 – Toán bằng tiếng Anh

#### Lớp 1

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-1-ket-noi-tri-thuc-c1139.html](https://loigiaihay.com/sgk-toan-1-ket-noi-tri-thuc-c1139.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-en-g1-b01` — Các số 0, 1, 2, 3, 4, 5 | Số đến 5 |
| 1 | 1 | `math-en-g1-b02` — Các số 6, 7, 8, 9, 10 | Số đến 10 |
| 1 | 2 | `math-en-g1-b03` — Nhiều hơn, ít hơn, bằng nhau | So sánh đến 10 |
| 1 | 3 | `math-en-g1-b04` — So sánh số | So sánh đến 10 |
| 1 | 4 | `math-en-g1-b05` — Mấy và mấy | Tách gộp đến 10 |
| 1 | 5 | `math-en-g1-b06` — Luyện tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10 |
| 1 | 6 | `math-en-g1-b07` — Hình vuông, hình tròn, hình tam giác, hình chữ nhật | Hình phẳng cơ bản |
| 1 | 7 | `math-en-g1-b08` — Thực hành lắp ghép, xếp hình | Ghép hình phẳng |
| 1 | 8 | `math-en-g1-b09` — Luyện tập chung | Hình phẳng cơ bản; Ghép hình phẳng |
| 1 | 9 | `math-en-g1-b10` — Phép cộng trong phạm vi 10 | Phép cộng đến 10 (không nhớ/mượn) |
| 1 | 10 | `math-en-g1-b11` — Phép trừ trong phạm vi 10 | Phép trừ đến 10 (không nhớ/mượn) |
| 1 | 10 | `math-en-g1-b12` — Bảng cộng, bảng trừ trong phạm vi 10 | Bảng cộng trừ đến 10 |
| 1 | 11 | `math-en-g1-b13` — Luyện tập chung | Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10 |
| 1 | 12 | `math-en-g1-b14` — Khối lập phương, khối hộp chữ nhật | Hình khối cơ bản |
| 1 | 13 | `math-en-g1-b15` — Vị trí, định hướng trong không gian | Vị trí trong không gian |
| 1 | 14 | `math-en-g1-b16` — Luyện tập chung | Hình khối cơ bản; Vị trí trong không gian |
| 1 | 15 | `math-en-g1-b17` — Ôn tập các số trong phạm vi 10 | Số đến 10 |
| 1 | 16 | `math-en-g1-b18` — Ôn tập phép cộng, phép trừ trong phạm vi 10 | Bảng cộng trừ đến 10 |
| 1 | 17 | `math-en-g1-b19` — Ôn tập hình học | Hình phẳng cơ bản; Hình khối cơ bản; Vị trí trong không gian |
| 1 | 18 | `math-en-g1-b20` — Ôn tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10; Hình phẳng cơ bản; Ghép hình phẳng; Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10; Hình khối cơ bản; Vị trí trong không gian |
| 2 | 19 | `math-en-g1-b21` — Số có hai chữ số | Số đến 100 |
| 2 | 19 | `math-en-g1-b22` — So sánh số có hai chữ số | So sánh số đến 100 |
| 2 | 20 | `math-en-g1-b23` — Bảng các số từ 1 đến 100 | Thứ tự số đến 100 |
| 2 | 21 | `math-en-g1-b24` — Luyện tập chung | Số đến 100; So sánh số đến 100; Thứ tự số đến 100 |
| 2 | 22 | `math-en-g1-b25` — Dài hơn, ngắn hơn | So sánh độ dài |
| 2 | 23 | `math-en-g1-b26` — Đơn vị đo độ dài | Đo độ dài cm |
| 2 | 23 | `math-en-g1-b27` — Thực hành ước lượng và đo độ dài | Đo độ dài cm |
| 2 | 24 | `math-en-g1-b28` — Luyện tập chung | So sánh độ dài; Đo độ dài cm |
| 2 | 25 | `math-en-g1-b29` — Phép cộng số có hai chữ số với số có một chữ số | Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 26 | `math-en-g1-b30` — Phép cộng số có hai chữ số với số có hai chữ số | Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 27 | `math-en-g1-b31` — Phép trừ số có hai chữ số cho số có một chữ số | Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 27 | `math-en-g1-b32` — Phép trừ số có hai chữ số cho số có hai chữ số | Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 28 | `math-en-g1-b33` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 29 | `math-en-g1-b34` — Xem giờ đúng trên đồng hồ | Xem giờ đúng |
| 2 | 30 | `math-en-g1-b35` — Ngày trong tuần | Ngày trong tuần |
| 2 | 31 | `math-en-g1-b36` — Thực hành xem lịch và giờ | Xem giờ đúng; Ngày trong tuần |
| 2 | 31 | `math-en-g1-b37` — Luyện tập chung | Xem giờ đúng; Ngày trong tuần |
| 2 | 32 | `math-en-g1-b38` — Ôn tập các số và phép tính trong phạm vi 10 | Số đến 10; Bảng cộng trừ đến 10 |
| 2 | 33 | `math-en-g1-b39` — Ôn tập các số và phép tính trong phạm vi 100 | Số đến 100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 2 | 34 | `math-en-g1-b40` — Ôn tập hình học và đo lường | Hình phẳng cơ bản; Hình khối cơ bản; Đo độ dài cm; Xem giờ đúng; Ngày trong tuần |
| 2 | 35 | `math-en-g1-b41` — Ôn tập chung | Số đến 5; Số đến 10; So sánh đến 10; Tách gộp đến 10; Hình phẳng cơ bản; Ghép hình phẳng; Phép cộng đến 10 (không nhớ/mượn); Phép trừ đến 10 (không nhớ/mượn); Bảng cộng trừ đến 10; Hình khối cơ bản; Vị trí trong không gian; Số đến 100; So sánh số đến 100; Thứ tự số đến 100; So sánh độ dài; Đo độ dài cm; Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Xem giờ đúng; Ngày trong tuần |

#### Lớp 2

Nguồn mục lục: [https://loigiaihay.com/toan-lop-2-ket-noi-tri-thuc-voi-cuoc-song-c625.html](https://loigiaihay.com/toan-lop-2-ket-noi-tri-thuc-voi-cuoc-song-c625.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-en-g2-b01` — Ôn tập các số đến 100 | Số đến 100 |
| 1 | 1 | `math-en-g2-b02` — Tia số. Số liền trước, số liền sau | Thứ tự số đến 100 |
| 1 | 2 | `math-en-g2-b03` — Các thành phần của phép cộng, phép trừ | Thành phần phép cộng trừ |
| 1 | 2 | `math-en-g2-b04` — Hơn, kém nhau bao nhiêu | Chênh lệch |
| 1 | 3 | `math-en-g2-b05` — Ôn tập phép cộng, phép trừ (không nhớ) trong phạm vi 100 | Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 1 | 3 | `math-en-g2-b06` — Luyện tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100 |
| 1 | 4 | `math-en-g2-b07` — Phép cộng (qua 10) trong phạm vi 20 | Phép cộng đến 20 (qua 10) |
| 1 | 4 | `math-en-g2-b08` — Bảng cộng (qua 10) | Phép cộng đến 20 (qua 10) |
| 1 | 5 | `math-en-g2-b09` — Bài toán về thêm, bớt một số đơn vị | Thêm bớt một số đơn vị |
| 1 | 5 | `math-en-g2-b10` — Luyện tập chung | Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị |
| 1 | 6 | `math-en-g2-b11` — Phép trừ (qua 10) trong phạm vi 20 | Phép trừ đến 20 (qua 10) |
| 1 | 6 | `math-en-g2-b12` — Bảng trừ (qua 10) | Phép trừ đến 20 (qua 10) |
| 1 | 7 | `math-en-g2-b13` — Bài toán về nhiều hơn, ít hơn một số đơn vị | Nhiều hơn ít hơn |
| 1 | 7 | `math-en-g2-b14` — Luyện tập chung | Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn |
| 1 | 8 | `math-en-g2-b15` — Ki-lô-gam | Ki-lô-gam |
| 1 | 8 | `math-en-g2-b16` — Lít | Lít |
| 1 | 9 | `math-en-g2-b17` — Thực hành và trải nghiệm với các đơn vị ki-lô-gam, lít | Ki-lô-gam; Lít |
| 1 | 9 | `math-en-g2-b18` — Luyện tập chung | Ki-lô-gam; Lít |
| 1 | 10 | `math-en-g2-b19` — Phép cộng (có nhớ) số có hai chữ số với số có một chữ số | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 10 | `math-en-g2-b20` — Phép cộng (có nhớ) số có hai chữ số với số có hai chữ số | Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 11 | `math-en-g2-b21` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 11 | `math-en-g2-b22` — Phép trừ (có nhớ) số có hai chữ số cho số có một chữ số | Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 12 | `math-en-g2-b23` — Phép trừ (có nhớ) số có hai chữ số cho số có hai chữ số | Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 12 | `math-en-g2-b24` — Luyện tập chung | Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 13 | `math-en-g2-b25` — Điểm, đoạn thẳng, đường thẳng, đường cong, ba điểm thẳng hàng | Điểm và đường |
| 1 | 13 | `math-en-g2-b26` — Đường gấp khúc. Hình tứ giác | Đường gấp khúc và tứ giác |
| 1 | 14 | `math-en-g2-b27` — Thực hành gấp, cắt, ghép, xếp hình. Vẽ đoạn thẳng | Thực hành vẽ và ghép |
| 1 | 14 | `math-en-g2-b28` — Luyện tập chung | Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép |
| 1 | 15 | `math-en-g2-b29` — Ngày - giờ, giờ - phút | Ngày giờ và phút |
| 1 | 15 | `math-en-g2-b30` — Ngày - tháng | Ngày tháng |
| 1 | 16 | `math-en-g2-b31` — Thực hành và trải nghiệm xem đồng hồ, xem lịch | Ngày giờ và phút; Ngày tháng |
| 1 | 16 | `math-en-g2-b32` — Luyện tập chung | Ngày giờ và phút; Ngày tháng |
| 1 | 17 | `math-en-g2-b33` — Ôn tập phép cộng, phép trừ trong phạm vi 20, 100 | Phép cộng đến 20 (qua 10); Phép trừ đến 20 (qua 10); Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 1 | 17 | `math-en-g2-b34` — Ôn tập hình phẳng | Điểm và đường; Đường gấp khúc và tứ giác |
| 1 | 18 | `math-en-g2-b35` — Ôn tập đo lường | Ki-lô-gam; Lít; Ngày giờ và phút; Ngày tháng |
| 1 | 18 | `math-en-g2-b36` — Ôn tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn; Ki-lô-gam; Lít; Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép; Ngày giờ và phút; Ngày tháng |
| 2 | 19 | `math-en-g2-b37` — Phép nhân | Khái niệm phép nhân |
| 2 | 19 | `math-en-g2-b38` — Thừa số, tích | Thừa số và tích |
| 2 | 19 | `math-en-g2-b39` — Bảng nhân 2 | Bảng nhân 2 |
| 2 | 20 | `math-en-g2-b40` — Bảng nhân 5 | Bảng nhân 5 |
| 2 | 20 | `math-en-g2-b41` — Phép chia | Khái niệm phép chia |
| 2 | 21 | `math-en-g2-b42` — Số bị chia, số chia, thương | Số bị chia, số chia, thương |
| 2 | 21 | `math-en-g2-b43` — Bảng chia 2 | Bảng chia 2 |
| 2 | 22 | `math-en-g2-b44` — Bảng chia 5 | Bảng chia 5 |
| 2 | 22 | `math-en-g2-b45` — Luyện tập chung | Khái niệm phép nhân; Thừa số và tích; Bảng nhân 2; Bảng nhân 5; Khái niệm phép chia; Số bị chia, số chia, thương; Bảng chia 2; Bảng chia 5 |
| 2 | 22 | `math-en-g2-b46` — Khối trụ, khối cầu | Khối trụ và khối cầu |
| 2 | 23 | `math-en-g2-b47` — Luyện tập chung | Khối trụ và khối cầu |
| 2 | 23 | `math-en-g2-b48` — Đơn vị, chục, trăm, nghìn | Số đến 1000 |
| 2 | 24 | `math-en-g2-b49` — Các số tròn trăm, tròn chục | Số tròn trăm tròn chục |
| 2 | 24 | `math-en-g2-b50` — So sánh các số tròn trăm, tròn chục | So sánh số tròn |
| 2 | 25 | `math-en-g2-b51` — Số có ba chữ số | Số đến 1000 |
| 2 | 25 | `math-en-g2-b52` — Viết số thành tổng các trăm, chục, đơn vị | Cấu tạo số ba chữ số |
| 2 | 25 | `math-en-g2-b53` — So sánh các số có ba chữ số | So sánh số đến 1000 |
| 2 | 26 | `math-en-g2-b54` — Luyện tập chung | Số đến 1000; Số tròn trăm tròn chục; So sánh số tròn; Cấu tạo số ba chữ số; So sánh số đến 1000 |
| 2 | 26 | `math-en-g2-b55` — Đề-xi-mét. Mét. Ki-lô-mét | Độ dài dm, m, km |
| 2 | 27 | `math-en-g2-b56` — Giới thiệu tiền Việt Nam | Nhận biết tiền Việt Nam |
| 2 | 27 | `math-en-g2-b57` — Thực hành và trải nghiệm đo độ dài | Độ dài dm, m, km |
| 2 | 28 | `math-en-g2-b58` — Luyện tập chung | Độ dài dm, m, km; Nhận biết tiền Việt Nam |
| 2 | 28 | `math-en-g2-b59` — Phép cộng (không nhớ) trong phạm vi 1000 | Phép cộng đến 1000 (không nhớ/mượn) |
| 2 | 29 | `math-en-g2-b60` — Phép cộng (có nhớ) trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn) |
| 2 | 29 | `math-en-g2-b61` — Phép trừ (không nhớ) trong phạm vi 1000 | Phép trừ đến 1000 (không nhớ/mượn) |
| 2 | 29 | `math-en-g2-b62` — Phép trừ (có nhớ) trong phạm vi 1000 | Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 30 | `math-en-g2-b63` — Luyện tập chung | Phép cộng đến 1000 (không nhớ/mượn); Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (không nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 30 | `math-en-g2-b64` — Thu thập, phân loại, kiểm đếm số liệu | Kiểm đếm và phân loại |
| 2 | 31 | `math-en-g2-b65` — Biểu đồ tranh | Biểu đồ tranh |
| 2 | 31 | `math-en-g2-b66` — Chắc chắn, có thể, không thể | Khả năng xảy ra |
| 2 | 32 | `math-en-g2-b67` — Thực hành và trải nghiệm thu thập, phân loại, kiểm đếm số liệu | Kiểm đếm và phân loại |
| 2 | 32 | `math-en-g2-b68` — Ôn tập các số trong phạm vi 1000 | Số đến 1000; So sánh số đến 1000 |
| 2 | 32 | `math-en-g2-b69` — Ôn tập phép cộng, phép trừ trong phạm vi 100 | Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100 |
| 2 | 33 | `math-en-g2-b70` — Ôn tập phép cộng, phép trừ trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 2 | 33 | `math-en-g2-b71` — Ôn tập phép nhân, phép chia | Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5 |
| 2 | 34 | `math-en-g2-b72` — Ôn tập về hình học | Điểm và đường; Đường gấp khúc và tứ giác; Khối trụ và khối cầu |
| 2 | 34 | `math-en-g2-b73` — Ôn tập đo lường | Ki-lô-gam; Lít; Độ dài dm, m, km; Ngày giờ và phút; Ngày tháng; Nhận biết tiền Việt Nam |
| 2 | 35 | `math-en-g2-b74` — Ôn tập kiểm đếm số liệu và lựa chọn khả năng | Kiểm đếm và phân loại; Biểu đồ tranh; Khả năng xảy ra |
| 2 | 35 | `math-en-g2-b75` — Ôn tập chung | Số đến 100; Thứ tự số đến 100; Thành phần phép cộng trừ; Chênh lệch; Cộng số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100; Phép cộng đến 20 (qua 10); Thêm bớt một số đơn vị; Phép trừ đến 20 (qua 10); Nhiều hơn ít hơn; Ki-lô-gam; Lít; Cộng số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có một chữ số, có nhớ/mượn, kết quả 0–100; Trừ số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100; Điểm và đường; Đường gấp khúc và tứ giác; Thực hành vẽ và ghép; Ngày giờ và phút; Ngày tháng; Khái niệm phép nhân; Thừa số và tích; Bảng nhân 2; Bảng nhân 5; Khái niệm phép chia; Số bị chia, số chia, thương; Bảng chia 2; Bảng chia 5; Khối trụ và khối cầu; Số đến 1000; Số tròn trăm tròn chục; So sánh số tròn; Cấu tạo số ba chữ số; So sánh số đến 1000; Độ dài dm, m, km; Nhận biết tiền Việt Nam; Phép cộng đến 1000 (không nhớ/mượn); Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (không nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Kiểm đếm và phân loại; Biểu đồ tranh; Khả năng xảy ra |

#### Lớp 3

Nguồn mục lục: [https://www.thaytro.vn/sgk/toan-3](https://www.thaytro.vn/sgk/toan-3).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-en-g3-b01` — Ôn tập các số đến 1000 | Số đến 1000; So sánh số đến 1000 |
| 1 | 1 | `math-en-g3-b02` — Ôn tập phép cộng, phép trừ trong phạm vi 1000 | Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn) |
| 1 | 1 | `math-en-g3-b03` — Tìm thành phần trong phép cộng, phép trừ | Tìm thành phần cộng trừ |
| 1 | 2 | `math-en-g3-b04` — Ôn tập bảng nhân 2; 5, bảng chia 2; 5 | Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5 |
| 1 | 2 | `math-en-g3-b05` — Bảng nhân 3, bảng chia 3 | Bảng nhân, chia 3 |
| 1 | 3 | `math-en-g3-b06` — Bảng nhân 4, bảng chia 4 | Bảng nhân, chia 4 |
| 1 | 3 | `math-en-g3-b07` — Ôn tập hình học và đo lường | Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít |
| 1 | 3 | `math-en-g3-b08` — Luyện tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít |
| 1 | 4 | `math-en-g3-b09` — Bảng nhân 6, bảng chia 6 | Bảng nhân, chia 6 |
| 1 | 4 | `math-en-g3-b10` — Bảng nhân 7, bảng chia 7 | Bảng nhân, chia 7 |
| 1 | 5 | `math-en-g3-b11` — Bảng nhân 8, bảng chia 8 | Bảng nhân, chia 8 |
| 1 | 5 | `math-en-g3-b12` — Bảng nhân 9, bảng chia 9 | Bảng nhân, chia 9 |
| 1 | 5 | `math-en-g3-b13` — Tìm thành phần trong phép nhân, phép chia | Tìm thành phần nhân chia |
| 1 | 6 | `math-en-g3-b14` — Một phần mấy | Một phần mấy |
| 1 | 6 | `math-en-g3-b15` — Luyện tập chung | Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy |
| 1 | 7 | `math-en-g3-b16` — Điểm ở giữa, trung điểm của đoạn thẳng | Điểm giữa và trung điểm |
| 1 | 7 | `math-en-g3-b17` — Hình tròn. Tâm, bán kính, đường kính của hình tròn | Tâm, bán kính, đường kính |
| 1 | 7 | `math-en-g3-b18` — Góc, góc vuông, góc không vuông | Góc vuông và không vuông |
| 1 | 8 | `math-en-g3-b19` — Hình tam giác, hình tứ giác. Hình chữ nhật, hình vuông | Đặc điểm hình phẳng |
| 1 | 8 | `math-en-g3-b20` — Thực hành vẽ góc vuông, vẽ đường tròn, hình vuông, hình chữ nhật và vẽ trang trí | Vẽ hình và góc |
| 1 | 9 | `math-en-g3-b21` — Khối lập phương, khối hộp chữ nhật | Đặc điểm khối hộp |
| 1 | 9 | `math-en-g3-b22` — Luyện tập chung | Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp |
| 1 | 10 | `math-en-g3-b23` — Nhân số có hai chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100 |
| 1 | 10 | `math-en-g3-b24` — Gấp một số lên một số lần | Gấp một số lên nhiều lần |
| 1 | 10 | `math-en-g3-b25` — Phép chia hết, phép chia có dư | Chia hết và chia có dư |
| 1 | 11 | `math-en-g3-b26` — Chia số có hai chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 100 |
| 1 | 11 | `math-en-g3-b27` — Giảm một số đi một số lần | Giảm một số đi nhiều lần |
| 1 | 12 | `math-en-g3-b28` — Bài toán giải bằng hai bước tính | Bài toán hai bước |
| 1 | 12 | `math-en-g3-b29` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước |
| 1 | 12 | `math-en-g3-b30` — Mi-li-mét | Mi-li-mét |
| 1 | 13 | `math-en-g3-b31` — Gam | Gam |
| 1 | 13 | `math-en-g3-b32` — Mi-li-lít | Mi-li-lít |
| 1 | 14 | `math-en-g3-b33` — Nhiệt độ. Đơn vị đo nhiệt độ | Nhiệt độ |
| 1 | 14 | `math-en-g3-b34` — Thực hành và trải nghiệm với các đơn vị mi-li-mét, gam, mi-li-lít, độ C | Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 14 | `math-en-g3-b35` — Luyện tập chung | Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 15 | `math-en-g3-b36` — Nhân số có ba chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 15 | `math-en-g3-b37` — Chia số có ba chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 16 | `math-en-g3-b38` — Biểu thức số. Tính giá trị của biểu thức số | Giá trị biểu thức |
| 1 | 16 | `math-en-g3-b39` — So sánh số lớn gấp mấy lần số bé | So sánh gấp mấy lần |
| 1 | 16 | `math-en-g3-b40` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần |
| 1 | 17 | `math-en-g3-b41` — Ôn tập phép nhân, phép chia trong phạm vi 100, 1000 | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000 |
| 1 | 17 | `math-en-g3-b42` — Ôn tập biểu thức số | Giá trị biểu thức |
| 1 | 18 | `math-en-g3-b43` — Ôn tập hình học và đo lường | Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Đặc điểm khối hộp; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ |
| 1 | 18 | `math-en-g3-b44` — Ôn tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít; Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy; Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần |
| 2 | 19 | `math-en-g3-b45` — Các số có bốn chữ số. Số 10 000 | Số đến 10000 |
| 2 | 19 | `math-en-g3-b46` — So sánh các số trong phạm vi 10 000 | So sánh số đến 10000 |
| 2 | 19 | `math-en-g3-b47` — Làm quen với chữ số La Mã | Chữ số La Mã |
| 2 | 20 | `math-en-g3-b48` — Làm tròn số đến hàng chục, hàng trăm | Làm tròn đến chục trăm |
| 2 | 20 | `math-en-g3-b49` — Luyện tập chung | Số đến 10000; So sánh số đến 10000; Chữ số La Mã; Làm tròn đến chục trăm |
| 2 | 21 | `math-en-g3-b50` — Chu vi hình tam giác, hình tứ giác, hình chữ nhật, hình vuông | Chu vi hình phẳng |
| 2 | 21 | `math-en-g3-b51` — Diện tích của một hình. Xăng-ti-mét vuông | Diện tích và cm vuông |
| 2 | 22 | `math-en-g3-b52` — Diện tích hình chữ nhật, diện tích hình vuông | Diện tích hình chữ nhật vuông |
| 2 | 22 | `math-en-g3-b53` — Luyện tập chung | Chu vi hình phẳng; Diện tích và cm vuông; Diện tích hình chữ nhật vuông |
| 2 | 23 | `math-en-g3-b54` — Phép cộng trong phạm vi 10 000 | Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 23 | `math-en-g3-b55` — Phép trừ trong phạm vi 10 000 | Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 24 | `math-en-g3-b56` — Nhân số có bốn chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 24 | `math-en-g3-b57` — Chia số có bốn chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 24 | `math-en-g3-b58` — Luyện tập chung | Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000 |
| 2 | 25 | `math-en-g3-b59` — Các số có năm chữ số. Số 100 000 | Số đến 100000 |
| 2 | 25 | `math-en-g3-b60` — So sánh các số trong phạm vi 100 000 | So sánh số đến 100000 |
| 2 | 26 | `math-en-g3-b61` — Làm tròn số đến hàng nghìn, hàng chục nghìn | Làm tròn đến nghìn |
| 2 | 26 | `math-en-g3-b62` — Luyện tập chung | Số đến 100000; So sánh số đến 100000; Làm tròn đến nghìn |
| 2 | 27 | `math-en-g3-b63` — Phép cộng trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 27 | `math-en-g3-b64` — Phép trừ trong phạm vi 100 000 | Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 28 | `math-en-g3-b65` — Luyện tập chung | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 28 | `math-en-g3-b66` — Xem đồng hồ. Tháng - năm | Xem đồng hồ; Tháng năm |
| 2 | 29 | `math-en-g3-b67` — Thực hành xem đồng hồ, xem lịch | Xem đồng hồ; Tháng năm |
| 2 | 29 | `math-en-g3-b68` — Tiền Việt Nam | Tiền Việt Nam |
| 2 | 30 | `math-en-g3-b69` — Luyện tập chung | Xem đồng hồ; Tháng năm; Tiền Việt Nam |
| 2 | 30 | `math-en-g3-b70` — Nhân số có năm chữ số với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 30 | `math-en-g3-b71` — Chia số có năm chữ số cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 31 | `math-en-g3-b72` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 31 | `math-en-g3-b73` — Thu thập, phân loại, ghi chép số liệu. Bảng số liệu | Bảng số liệu |
| 2 | 32 | `math-en-g3-b74` — Khả năng xảy ra của một sự kiện | Khả năng sự kiện |
| 2 | 32 | `math-en-g3-b75` — Thực hành và trải nghiệm thu thập, phân loại, ghi chép số liệu, đọc bảng số liệu | Bảng số liệu |
| 2 | 33 | `math-en-g3-b76` — Ôn tập các số trong phạm vi 10 000, 100 000 | Số đến 10000; Số đến 100000; So sánh số đến 100000 |
| 2 | 33 | `math-en-g3-b77` — Ôn tập phép cộng, phép trừ trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài) |
| 2 | 34 | `math-en-g3-b78` — Ôn tập phép nhân, phép chia trong phạm vi 100 000 | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 2 | 34 | `math-en-g3-b79` — Ôn tập hình học và đo lường | Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Xem đồng hồ; Tháng năm; Mi-li-mét; Gam; Mi-li-lít |
| 2 | 35 | `math-en-g3-b80` — Ôn tập bảng số liệu, khả năng xảy ra của một sự kiện | Bảng số liệu; Khả năng sự kiện |
| 2 | 35 | `math-en-g3-b81` — Ôn tập chung | Số đến 1000; So sánh số đến 1000; Phép cộng đến 1000 (có nhớ/mượn); Phép trừ đến 1000 (có nhớ/mượn); Tìm thành phần cộng trừ; Bảng nhân 2; Bảng nhân 5; Bảng chia 2; Bảng chia 5; Bảng nhân, chia 3; Bảng nhân, chia 4; Điểm và đường; Đường gấp khúc và tứ giác; Độ dài dm, m, km; Ki-lô-gam; Lít; Bảng nhân, chia 6; Bảng nhân, chia 7; Bảng nhân, chia 8; Bảng nhân, chia 9; Tìm thành phần nhân chia; Một phần mấy; Điểm giữa và trung điểm; Tâm, bán kính, đường kính; Góc vuông và không vuông; Đặc điểm hình phẳng; Vẽ hình và góc; Đặc điểm khối hộp; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100; Gấp một số lên nhiều lần; Chia hết và chia có dư; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100; Giảm một số đi nhiều lần; Bài toán hai bước; Mi-li-mét; Gam; Mi-li-lít; Nhiệt độ; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 1000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 1000; Giá trị biểu thức; So sánh gấp mấy lần; Số đến 10000; So sánh số đến 10000; Chữ số La Mã; Làm tròn đến chục trăm; Chu vi hình phẳng; Diện tích và cm vuông; Diện tích hình chữ nhật vuông; Phép cộng đến 10000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 10000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 10000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 10000; Số đến 100000; So sánh số đến 100000; Làm tròn đến nghìn; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Xem đồng hồ; Tháng năm; Tiền Việt Nam; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Bảng số liệu; Khả năng sự kiện |

#### Lớp 4

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-4-ket-noi-tri-thuc-c1398.html](https://loigiaihay.com/sgk-toan-4-ket-noi-tri-thuc-c1398.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-en-g4-b01` — Ôn tập các số đến 100 000 | Số đến 100000; So sánh số đến 100000 |
| 1 | 1 | `math-en-g4-b02` — Ôn tập các phép tính trong phạm vi 100 000 | Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000 |
| 1 | 1 | `math-en-g4-b03` — Số chẵn, số lẻ | Số chẵn lẻ |
| 1 | 2 | `math-en-g4-b04` — Biểu thức chứa chữ | Biểu thức chứa chữ |
| 1 | 2 | `math-en-g4-b05` — Giải bài toán có ba bước tính | Bài toán ba bước |
| 1 | 3 | `math-en-g4-b06` — Luyện tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước |
| 1 | 3 | `math-en-g4-b07` — Đo góc, đơn vị đo góc | Đo góc |
| 1 | 4 | `math-en-g4-b08` — Góc nhọn, góc tù, góc bẹt | Góc nhọn tù bẹt |
| 1 | 4 | `math-en-g4-b09` — Luyện tập chung | Đo góc; Góc nhọn tù bẹt |
| 1 | 5 | `math-en-g4-b10` — Số có sáu chữ số. Số 1 000 000 | Số đến 1000000 |
| 1 | 5 | `math-en-g4-b11` — Hàng và lớp | Hàng và lớp |
| 1 | 6 | `math-en-g4-b12` — Các số trong phạm vi lớp triệu | Số đến 999999999 |
| 1 | 6 | `math-en-g4-b13` — Làm tròn số đến hàng trăm nghìn | Làm tròn đến trăm nghìn |
| 1 | 7 | `math-en-g4-b14` — So sánh các số có nhiều chữ số | So sánh số đến 999999999 |
| 1 | 7 | `math-en-g4-b15` — Làm quen với dãy số tự nhiên | Dãy số tự nhiên |
| 1 | 8 | `math-en-g4-b16` — Luyện tập chung | Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên |
| 1 | 8 | `math-en-g4-b17` — Yến, tạ, tấn | Yến tạ tấn |
| 1 | 9 | `math-en-g4-b18` — Đề-xi-mét vuông, mét vuông, mi-li-mét vuông | Đơn vị diện tích |
| 1 | 9 | `math-en-g4-b19` — Giây, thế kỉ | Giây và thế kỉ |
| 1 | 10 | `math-en-g4-b20` — Thực hành và trải nghiệm sử dụng một số đơn vị đo đại lượng | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 10 | `math-en-g4-b21` — Luyện tập chung | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 11 | `math-en-g4-b22` — Phép cộng các số có nhiều chữ số | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài) |
| 1 | 11 | `math-en-g4-b23` — Phép trừ các số có nhiều chữ số | Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài) |
| 1 | 12 | `math-en-g4-b24` — Tính chất giao hoán và kết hợp của phép cộng | Tính chất phép cộng |
| 1 | 12 | `math-en-g4-b25` — Tìm hai số biết tổng và hiệu của hai số đó | Tổng và hiệu |
| 1 | 13 | `math-en-g4-b26` — Luyện tập chung | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu |
| 1 | 13 | `math-en-g4-b27` — Hai đường thẳng vuông góc | Vuông góc |
| 1 | 14 | `math-en-g4-b28` — Thực hành và trải nghiệm vẽ hai đường thẳng vuông góc | Vuông góc |
| 1 | 14 | `math-en-g4-b29` — Hai đường thẳng song song | Song song |
| 1 | 15 | `math-en-g4-b30` — Thực hành và trải nghiệm vẽ hai đường thẳng song song | Song song |
| 1 | 15 | `math-en-g4-b31` — Hình bình hành, hình thoi | Hình bình hành và hình thoi |
| 1 | 16 | `math-en-g4-b32` — Luyện tập chung | Vuông góc; Song song; Hình bình hành và hình thoi |
| 1 | 16 | `math-en-g4-b33` — Ôn tập các số đến lớp triệu | Số đến 999999999; So sánh số đến 999999999 |
| 1 | 17 | `math-en-g4-b34` — Ôn tập phép cộng, phép trừ | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tổng và hiệu |
| 1 | 17 | `math-en-g4-b35` — Ôn tập hình học | Đo góc; Góc nhọn tù bẹt; Vuông góc; Song song; Hình bình hành và hình thoi |
| 1 | 18 | `math-en-g4-b36` — Ôn tập đo lường | Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ |
| 1 | 18 | `math-en-g4-b37` — Ôn tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước; Đo góc; Góc nhọn tù bẹt; Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên; Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu; Vuông góc; Song song; Hình bình hành và hình thoi |
| 2 | 19 | `math-en-g4-b38` — Nhân với số có một chữ số | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 19 | `math-en-g4-b39` — Chia cho số có một chữ số | Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 19 | `math-en-g4-b40` — Tính chất giao hoán và kết hợp của phép nhân | Tính chất phép nhân |
| 2 | 20 | `math-en-g4-b41` — Nhân, chia với 10, 100, 1 000,... | Nhân chia với lũy thừa 10 |
| 2 | 20 | `math-en-g4-b42` — Tính chất phân phối của phép nhân đối với phép cộng | Phân phối phép nhân với cộng |
| 2 | 21 | `math-en-g4-b43` — Nhân với số có hai chữ số | Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 21 | `math-en-g4-b44` — Chia cho số có hai chữ số | Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 22 | `math-en-g4-b45` — Thực hành và trải nghiệm ước lượng trong tính toán | Ước lượng tính toán |
| 2 | 22 | `math-en-g4-b46` — Tìm số trung bình cộng | Trung bình cộng |
| 2 | 23 | `math-en-g4-b47` — Bài toán liên quan đến rút về đơn vị | Rút về đơn vị |
| 2 | 23 | `math-en-g4-b48` — Luyện tập chung | Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999; Tính chất phép nhân; Nhân chia với lũy thừa 10; Phân phối phép nhân với cộng; Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Ước lượng tính toán; Trung bình cộng; Rút về đơn vị |
| 2 | 24 | `math-en-g4-b49` — Dãy số liệu thống kê | Dãy số liệu |
| 2 | 24 | `math-en-g4-b50` — Biểu đồ cột | Biểu đồ cột |
| 2 | 25 | `math-en-g4-b51` — Số lần xuất hiện của một sự kiện | Số lần xuất hiện |
| 2 | 25 | `math-en-g4-b52` — Luyện tập chung | Dãy số liệu; Biểu đồ cột; Số lần xuất hiện |
| 2 | 26 | `math-en-g4-b53` — Khái niệm phân số | Khái niệm phân số |
| 2 | 26 | `math-en-g4-b54` — Phân số và phép chia số tự nhiên | Phân số và phép chia |
| 2 | 27 | `math-en-g4-b55` — Tính chất cơ bản của phân số | Phân số bằng nhau |
| 2 | 27 | `math-en-g4-b56` — Rút gọn phân số | Rút gọn phân số |
| 2 | 27 | `math-en-g4-b57` — Quy đồng mẫu số các phân số | Quy đồng mẫu số |
| 2 | 28 | `math-en-g4-b58` — So sánh phân số | So sánh phân số |
| 2 | 28 | `math-en-g4-b59` — Luyện tập chung | Khái niệm phân số; Phân số và phép chia; Phân số bằng nhau; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số |
| 2 | 29 | `math-en-g4-b60` — Phép cộng phân số | Cộng phân số |
| 2 | 29 | `math-en-g4-b61` — Phép trừ phân số | Trừ phân số |
| 2 | 30 | `math-en-g4-b62` — Luyện tập chung | Cộng phân số; Trừ phân số |
| 2 | 30 | `math-en-g4-b63` — Phép nhân phân số | Nhân phân số |
| 2 | 31 | `math-en-g4-b64` — Phép chia phân số | Chia phân số |
| 2 | 31 | `math-en-g4-b65` — Tìm phân số của một số | Tìm phân số của một số |
| 2 | 32 | `math-en-g4-b66` — Luyện tập chung | Nhân phân số; Chia phân số; Tìm phân số của một số |
| 2 | 32 | `math-en-g4-b67` — Ôn tập số tự nhiên | Số đến 999999999; So sánh số đến 999999999 |
| 2 | 33 | `math-en-g4-b68` — Ôn tập phép tính với số tự nhiên | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 2 | 33 | `math-en-g4-b69` — Ôn tập phân số | Khái niệm phân số; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số |
| 2 | 34 | `math-en-g4-b70` — Ôn tập phép tính với phân số | Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Tìm phân số của một số |
| 2 | 34 | `math-en-g4-b71` — Ôn tập hình học và đo lường | Góc nhọn tù bẹt; Hình bình hành và hình thoi; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 2 | 35 | `math-en-g4-b72` — Ôn tập một số yếu tố thống kê và xác suất | Dãy số liệu; Biểu đồ cột; Số lần xuất hiện |
| 2 | 35 | `math-en-g4-b73` — Ôn tập chung | Số đến 100000; So sánh số đến 100000; Phép cộng đến 100000 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 100000 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có một chữ số, số và kết quả trong phạm vi 100000; Phép chia với số có một chữ số, số và kết quả trong phạm vi 100000; Số chẵn lẻ; Biểu thức chứa chữ; Bài toán ba bước; Đo góc; Góc nhọn tù bẹt; Số đến 1000000; Hàng và lớp; Số đến 999999999; Làm tròn đến trăm nghìn; So sánh số đến 999999999; Dãy số tự nhiên; Yến tạ tấn; Đơn vị diện tích; Giây và thế kỉ; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Tính chất phép cộng; Tổng và hiệu; Vuông góc; Song song; Hình bình hành và hình thoi; Phép nhân với số có một chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có một chữ số, số và kết quả trong phạm vi 999999999; Tính chất phép nhân; Nhân chia với lũy thừa 10; Phân phối phép nhân với cộng; Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Ước lượng tính toán; Trung bình cộng; Rút về đơn vị; Dãy số liệu; Biểu đồ cột; Số lần xuất hiện; Khái niệm phân số; Phân số và phép chia; Phân số bằng nhau; Rút gọn phân số; Quy đồng mẫu số; So sánh phân số; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Tìm phân số của một số |

#### Lớp 5

Nguồn mục lục: [https://loigiaihay.com/sgk-toan-5-ket-noi-tri-thuc-c1728.html](https://loigiaihay.com/sgk-toan-5-ket-noi-tri-thuc-c1728.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `math-en-g5-b01` — Ôn tập các số tự nhiên | Số đến 999999999; So sánh số đến 999999999 |
| 1 | 1 | `math-en-g5-b02` — Ôn tập các phép tính với số tự nhiên | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999 |
| 1 | 2 | `math-en-g5-b03` — Ôn tập phân số | Khái niệm phân số; Rút gọn phân số; So sánh phân số |
| 1 | 2 | `math-en-g5-b04` — Phân số thập phân | Phân số thập phân |
| 1 | 3 | `math-en-g5-b05` — Ôn tập các phép tính với phân số | Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số |
| 1 | 3 | `math-en-g5-b06` — Cộng, trừ hai phân số khác mẫu số | Cộng phân số; Trừ phân số |
| 1 | 4 | `math-en-g5-b07` — Hỗn số | Hỗn số |
| 1 | 4 | `math-en-g5-b08` — Ôn tập hình học và đo lường | Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 1 | 5 | `math-en-g5-b09` — Luyện tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ |
| 1 | 5 | `math-en-g5-b10` — Khái niệm số thập phân | Số thập phân |
| 1 | 6 | `math-en-g5-b11` — So sánh các số thập phân | So sánh số thập phân |
| 1 | 6 | `math-en-g5-b12` — Viết số đo đại lượng dưới dạng số thập phân | Số đo dạng thập phân |
| 1 | 7 | `math-en-g5-b13` — Làm tròn số thập phân | Làm tròn số thập phân |
| 1 | 7 | `math-en-g5-b14` — Luyện tập chung | Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân |
| 1 | 8 | `math-en-g5-b15` — Ki-lô-mét vuông. Héc-ta | km² và héc-ta |
| 1 | 8 | `math-en-g5-b16` — Các đơn vị đo diện tích | Đổi đơn vị diện tích |
| 1 | 9 | `math-en-g5-b17` — Thực hành và trải nghiệm với một số đơn vị đo đại lượng | Đổi đơn vị diện tích; Số đo dạng thập phân |
| 1 | 9 | `math-en-g5-b18` — Luyện tập chung | km² và héc-ta; Đổi đơn vị diện tích; Số đo dạng thập phân |
| 1 | 10 | `math-en-g5-b19` — Phép cộng số thập phân | Cộng số thập phân |
| 1 | 10 | `math-en-g5-b20` — Phép trừ số thập phân | Trừ số thập phân |
| 1 | 11 | `math-en-g5-b21` — Phép nhân số thập phân | Nhân số thập phân |
| 1 | 11 | `math-en-g5-b22` — Phép chia số thập phân | Chia số thập phân |
| 1 | 12 | `math-en-g5-b23` — Nhân, chia số thập phân với 10; 100; 1 000;... hoặc với 0,1; 0,01; 0,001;... | Nhân chia với 10 và 0,1 |
| 1 | 12 | `math-en-g5-b24` — Luyện tập chung | Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1 |
| 1 | 13 | `math-en-g5-b25` — Hình tam giác. Diện tích hình tam giác | Diện tích tam giác |
| 1 | 13 | `math-en-g5-b26` — Hình thang. Diện tích hình thang | Diện tích hình thang |
| 1 | 14 | `math-en-g5-b27` — Đường tròn. Chu vi và diện tích hình tròn | Chu vi và diện tích hình tròn |
| 1 | 14 | `math-en-g5-b28` — Thực hành và trải nghiệm đo, vẽ, lắp ghép, tạo hình | Thực hành hình phẳng |
| 1 | 15 | `math-en-g5-b29` — Luyện tập chung | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng |
| 1 | 15 | `math-en-g5-b30` — Ôn tập số thập phân | Số thập phân; So sánh số thập phân; Làm tròn số thập phân |
| 1 | 16 | `math-en-g5-b31` — Ôn tập các phép tính với số thập phân | Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân |
| 1 | 16 | `math-en-g5-b32` — Ôn tập một số hình phẳng | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn |
| 1 | 17 | `math-en-g5-b33` — Ôn tập diện tích, chu vi một số hình phẳng | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Diện tích hình chữ nhật vuông |
| 1 | 17 | `math-en-g5-b34` — Ôn tập đo lường | Số đo dạng thập phân; Đổi đơn vị diện tích; km² và héc-ta |
| 1 | 18 | `math-en-g5-b35` — Ôn tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ; Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân; km² và héc-ta; Đổi đơn vị diện tích; Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1; Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng |
| 2 | 19 | `math-en-g5-b36` — Tỉ số. Tỉ số phần trăm | Tỉ số và phần trăm |
| 2 | 19 | `math-en-g5-b37` — Tỉ lệ bản đồ và ứng dụng | Tỉ lệ bản đồ |
| 2 | 19 | `math-en-g5-b38` — Tìm hai số khi biết tổng và tỉ số của hai số đó | Tổng và tỉ số |
| 2 | 20 | `math-en-g5-b39` — Tìm hai số khi biết hiệu và tỉ số của hai số đó | Hiệu và tỉ số |
| 2 | 20 | `math-en-g5-b40` — Tìm tỉ số phần trăm của hai số | Tìm tỉ số phần trăm |
| 2 | 21 | `math-en-g5-b41` — Tìm giá trị phần trăm của một số | Tìm giá trị phần trăm |
| 2 | 21 | `math-en-g5-b42` — Máy tính cầm tay | Máy tính cầm tay |
| 2 | 21 | `math-en-g5-b43` — Thực hành và trải nghiệm sử dụng máy tính cầm tay | Máy tính cầm tay |
| 2 | 22 | `math-en-g5-b44` — Luyện tập chung | Tỉ số và phần trăm; Tỉ lệ bản đồ; Tổng và tỉ số; Hiệu và tỉ số; Tìm tỉ số phần trăm; Tìm giá trị phần trăm; Máy tính cầm tay |
| 2 | 22 | `math-en-g5-b45` — Thể tích của một hình | Khái niệm thể tích |
| 2 | 23 | `math-en-g5-b46` — Xăng-ti-mét khối. Đề-xi-mét khối | cm khối và dm khối |
| 2 | 23 | `math-en-g5-b47` — Mét khối | Mét khối |
| 2 | 24 | `math-en-g5-b48` — Luyện tập chung | Khái niệm thể tích; cm khối và dm khối; Mét khối |
| 2 | 24 | `math-en-g5-b49` — Hình khai triển của hình lập phương, hình hộp chữ nhật và hình trụ | Hình khai triển |
| 2 | 24 | `math-en-g5-b50` — Diện tích xung quanh và diện tích toàn phần của hình hộp chữ nhật | Diện tích hộp chữ nhật |
| 2 | 25 | `math-en-g5-b51` — Diện tích xung quanh và diện tích toàn phần của hình lập phương | Diện tích lập phương |
| 2 | 25 | `math-en-g5-b52` — Thể tích của hình hộp chữ nhật | Thể tích hộp chữ nhật |
| 2 | 26 | `math-en-g5-b53` — Thể tích của hình lập phương | Thể tích lập phương |
| 2 | 26 | `math-en-g5-b54` — Thực hành tính toán và ước lượng thể tích một số hình khối | Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 27 | `math-en-g5-b55` — Luyện tập chung | Hình khai triển; Diện tích hộp chữ nhật; Diện tích lập phương; Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 27 | `math-en-g5-b56` — Các đơn vị đo thời gian | Đơn vị thời gian |
| 2 | 27 | `math-en-g5-b57` — Cộng trừ số đo thời gian | Cộng trừ số đo thời gian |
| 2 | 28 | `math-en-g5-b58` — Nhân chia số đo thời gian với một số | Nhân chia thời gian |
| 2 | 28 | `math-en-g5-b59` — Vận tốc của một chuyển động đều | Vận tốc đều |
| 2 | 29 | `math-en-g5-b60` — Quãng đường, thời gian của một chuyển động đều | Quãng đường và thời gian |
| 2 | 29 | `math-en-g5-b61` — Thực hành tính toán và ước lượng về vận tốc, quãng đường, thời gian trong chuyển động đều | Vận tốc đều; Quãng đường và thời gian |
| 2 | 30 | `math-en-g5-b62` — Luyện tập chung | Đơn vị thời gian; Cộng trừ số đo thời gian; Nhân chia thời gian; Vận tốc đều; Quãng đường và thời gian |
| 2 | 30 | `math-en-g5-b63` — Thu thập, phân loại, sắp xếp các số liệu | Thu thập và phân tích số liệu |
| 2 | 30 | `math-en-g5-b64` — Biểu đồ hình quạt tròn | Biểu đồ quạt tròn |
| 2 | 31 | `math-en-g5-b65` — Tỉ số của số lần lặp lại một sự kiện so với tổng số lần thực hiện | Tỉ số số lần lặp |
| 2 | 31 | `math-en-g5-b66` — Thực hành và trải nghiệm thu thập, phân tích, biểu diễn các số liệu thống kê | Thu thập và phân tích số liệu; Biểu đồ quạt tròn |
| 2 | 32 | `math-en-g5-b67` — Luyện tập chung | Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |
| 2 | 32 | `math-en-g5-b68` — Ôn tập số tự nhiên, phân số, số thập phân | Số đến 999999999; Khái niệm phân số; Số thập phân |
| 2 | 33 | `math-en-g5-b69` — Ôn tập các phép tính với số tự nhiên, phân số, số thập phân | Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Cộng phân số; Trừ phân số; Nhân số thập phân; Chia số thập phân |
| 2 | 33 | `math-en-g5-b70` — Ôn tập tỉ số, tỉ số phần trăm | Tỉ số và phần trăm; Tìm tỉ số phần trăm; Tìm giá trị phần trăm |
| 2 | 33 | `math-en-g5-b71` — Ôn tập hình học | Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thể tích hộp chữ nhật; Thể tích lập phương |
| 2 | 34 | `math-en-g5-b72` — Ôn tập đo lường | Đổi đơn vị diện tích; cm khối và dm khối; Mét khối; Đơn vị thời gian |
| 2 | 34 | `math-en-g5-b73` — Ôn tập toán chuyển động đều | Vận tốc đều; Quãng đường và thời gian |
| 2 | 35 | `math-en-g5-b74` — Ôn tập một số yếu tố thống kê và xác suất | Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |
| 2 | 35 | `math-en-g5-b75` — Ôn tập chung | Số đến 999999999; So sánh số đến 999999999; Phép cộng đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép trừ đến 999999999 (có hoặc không nhớ/mượn theo bài); Phép nhân với số có hai chữ số, số và kết quả trong phạm vi 999999999; Phép chia với số có hai chữ số, số và kết quả trong phạm vi 999999999; Khái niệm phân số; Rút gọn phân số; So sánh phân số; Phân số thập phân; Cộng phân số; Trừ phân số; Nhân phân số; Chia phân số; Hỗn số; Chu vi hình phẳng; Diện tích hình chữ nhật vuông; Đơn vị diện tích; Yến tạ tấn; Giây và thế kỉ; Số thập phân; So sánh số thập phân; Số đo dạng thập phân; Làm tròn số thập phân; km² và héc-ta; Đổi đơn vị diện tích; Cộng số thập phân; Trừ số thập phân; Nhân số thập phân; Chia số thập phân; Nhân chia với 10 và 0,1; Diện tích tam giác; Diện tích hình thang; Chu vi và diện tích hình tròn; Thực hành hình phẳng; Tỉ số và phần trăm; Tỉ lệ bản đồ; Tổng và tỉ số; Hiệu và tỉ số; Tìm tỉ số phần trăm; Tìm giá trị phần trăm; Máy tính cầm tay; Khái niệm thể tích; cm khối và dm khối; Mét khối; Hình khai triển; Diện tích hộp chữ nhật; Diện tích lập phương; Thể tích hộp chữ nhật; Thể tích lập phương; Đơn vị thời gian; Cộng trừ số đo thời gian; Nhân chia thời gian; Vận tốc đều; Quãng đường và thời gian; Thu thập và phân tích số liệu; Biểu đồ quạt tròn; Tỉ số số lần lặp |

### Môn 3 – Tiếng Việt

#### Lớp 1

Nguồn mục lục: [https://irukaedu.vn/tieng-viet-lop-1-ket-noi-tri-thuc](https://irukaedu.vn/tieng-viet-lop-1-ket-noi-tri-thuc).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 2 | `vi-g1-phonics-b01` — A a | A a |
| 1 | 2 | `vi-g1-phonics-b02` — B b – dấu huyền | B b – dấu huyền |
| 1 | 2 | `vi-g1-phonics-b03` — C c – dấu sắc | C c – dấu sắc |
| 1 | 2 | `vi-g1-phonics-b04` — E e Ê ê | E e Ê ê |
| 1 | 2 | `vi-g1-phonics-b05` — Ôn tập và kể chuyện | A a; B b – dấu huyền; C c – dấu sắc; E e Ê ê |
| 1 | 3 | `vi-g1-phonics-b06` — O o – dấu hỏi | O o – dấu hỏi |
| 1 | 3 | `vi-g1-phonics-b07` — Ô ô – dấu nặng | Ô ô – dấu nặng |
| 1 | 3 | `vi-g1-phonics-b08` — D d Đ đ | D d Đ đ |
| 1 | 3 | `vi-g1-phonics-b09` — Ơ ơ – dấu ngã | Ơ ơ – dấu ngã |
| 1 | 3 | `vi-g1-phonics-b10` — Ôn tập và kể chuyện | O o – dấu hỏi; Ô ô – dấu nặng; D d Đ đ; Ơ ơ – dấu ngã |
| 1 | 4 | `vi-g1-phonics-b11` — I i K k | I i K k |
| 1 | 4 | `vi-g1-phonics-b12` — H h L l | H h L l |
| 1 | 4 | `vi-g1-phonics-b13` — U u Ư ư | U u Ư ư |
| 1 | 4 | `vi-g1-phonics-b14` — Ch ch Kh kh | Ch ch Kh kh |
| 1 | 4 | `vi-g1-phonics-b15` — Ôn tập và kể chuyện | I i K k; H h L l; U u Ư ư; Ch ch Kh kh |
| 1 | 5 | `vi-g1-phonics-b16` — M m N n | M m N n |
| 1 | 5 | `vi-g1-phonics-b17` — G g Gi gi | G g Gi gi |
| 1 | 5 | `vi-g1-phonics-b18` — Gh gh Nh nh | Gh gh Nh nh |
| 1 | 5 | `vi-g1-phonics-b19` — Ng ng Ngh ngh | Ng ng Ngh ngh |
| 1 | 5 | `vi-g1-phonics-b20` — Ôn tập và kể chuyện | M m N n; G g Gi gi; Gh gh Nh nh; Ng ng Ngh ngh |
| 1 | 6 | `vi-g1-phonics-b21` — R r S s | R r S s |
| 1 | 6 | `vi-g1-phonics-b22` — T t Tr tr | T t Tr tr |
| 1 | 6 | `vi-g1-phonics-b23` — Th th ia | Th th ia |
| 1 | 6 | `vi-g1-phonics-b24` — ua ưa | ua ưa |
| 1 | 6 | `vi-g1-phonics-b25` — Ôn tập và kể chuyện | R r S s; T t Tr tr; Th th ia; ua ưa |
| 1 | 7 | `vi-g1-phonics-b26` — Ph ph Qu qu | Ph ph Qu qu |
| 1 | 7 | `vi-g1-phonics-b27` — V v X x | V v X x |
| 1 | 7 | `vi-g1-phonics-b28` — Y y | Y y |
| 1 | 7 | `vi-g1-phonics-b29` — Luyện tập chính tả | Luyện tập chính tả |
| 1 | 7 | `vi-g1-phonics-b30` — Ôn tập và kể chuyện | Ph ph Qu qu; V v X x; Y y; Luyện tập chính tả |
| 1 | 8 | `vi-g1-phonics-b31` — an ăn ân | an ăn ân |
| 1 | 8 | `vi-g1-phonics-b32` — on ôn ơn | on ôn ơn |
| 1 | 8 | `vi-g1-phonics-b33` — en ên in un | en ên in un |
| 1 | 8 | `vi-g1-phonics-b34` — am ăm âm | am ăm âm |
| 1 | 8 | `vi-g1-phonics-b35` — Ôn tập và kể chuyện | an ăn ân; on ôn ơn; en ên in un; am ăm âm |
| 1 | 9 | `vi-g1-phonics-b36` — om ôm ơm | om ôm ơm |
| 1 | 9 | `vi-g1-phonics-b37` — em êm im um | em êm im um |
| 1 | 9 | `vi-g1-phonics-b38` — ai ay ây | ai ay ây |
| 1 | 9 | `vi-g1-phonics-b39` — oi ôi ơi | oi ôi ơi |
| 1 | 9 | `vi-g1-phonics-b40` — Ôn tập và kể chuyện | om ôm ơm; em êm im um; ai ay ây; oi ôi ơi |
| 1 | 10 | `vi-g1-phonics-b41` — ui ưi | ui ưi |
| 1 | 10 | `vi-g1-phonics-b42` — ao eo | ao eo |
| 1 | 10 | `vi-g1-phonics-b43` — au âu êu | au âu êu |
| 1 | 10 | `vi-g1-phonics-b44` — iu ưu | iu ưu |
| 1 | 10 | `vi-g1-phonics-b45` — Ôn tập và kể chuyện | ui ưi; ao eo; au âu êu; iu ưu |
| 1 | 11 | `vi-g1-phonics-b46` — ac ăc âc | ac ăc âc |
| 1 | 11 | `vi-g1-phonics-b47` — oc ôc uc ưc | oc ôc uc ưc |
| 1 | 11 | `vi-g1-phonics-b48` — at ăt ât | at ăt ât |
| 1 | 11 | `vi-g1-phonics-b49` — ot ôt ơt | ot ôt ơt |
| 1 | 11 | `vi-g1-phonics-b50` — Ôn tập và kể chuyện | ac ăc âc; oc ôc uc ưc; at ăt ât; ot ôt ơt |
| 1 | 12 | `vi-g1-phonics-b51` — et êt it | et êt it |
| 1 | 12 | `vi-g1-phonics-b52` — ut ưt | ut ưt |
| 1 | 12 | `vi-g1-phonics-b53` — ap ăp âp | ap ăp âp |
| 1 | 12 | `vi-g1-phonics-b54` — op ôp ơp | op ôp ơp |
| 1 | 12 | `vi-g1-phonics-b55` — Ôn tập và kể chuyện | et êt it; ut ưt; ap ăp âp; op ôp ơp |
| 1 | 13 | `vi-g1-phonics-b56` — ep êp ip up | ep êp ip up |
| 1 | 13 | `vi-g1-phonics-b57` — anh ênh inh | anh ênh inh |
| 1 | 13 | `vi-g1-phonics-b58` — ach êch ich | ach êch ich |
| 1 | 13 | `vi-g1-phonics-b59` — ang ăng âng | ang ăng âng |
| 1 | 13 | `vi-g1-phonics-b60` — Ôn tập và kể chuyện | ep êp ip up; anh ênh inh; ach êch ich; ang ăng âng |
| 1 | 14 | `vi-g1-phonics-b61` — ong ông ung ưng | ong ông ung ưng |
| 1 | 14 | `vi-g1-phonics-b62` — iêc iên iêp | iêc iên iêp |
| 1 | 14 | `vi-g1-phonics-b63` — iêng iêm yên | iêng iêm yên |
| 1 | 14 | `vi-g1-phonics-b64` — iêt iêu yêu | iêt iêu yêu |
| 1 | 14 | `vi-g1-phonics-b65` — Ôn tập và kể chuyện | ong ông ung ưng; iêc iên iêp; iêng iêm yên; iêt iêu yêu |
| 1 | 15 | `vi-g1-phonics-b66` — uôi uôm | uôi uôm |
| 1 | 15 | `vi-g1-phonics-b67` — uôc uôt | uôc uôt |
| 1 | 15 | `vi-g1-phonics-b68` — uôn uông | uôn uông |
| 1 | 15 | `vi-g1-phonics-b69` — ươi ươu | ươi ươu |
| 1 | 15 | `vi-g1-phonics-b70` — Ôn tập và kể chuyện | uôi uôm; uôc uôt; uôn uông; ươi ươu |
| 1 | 16 | `vi-g1-phonics-b71` — ươc ươt | ươc ươt |
| 1 | 16 | `vi-g1-phonics-b72` — ươm ươp | ươm ươp |
| 1 | 16 | `vi-g1-phonics-b73` — ươn ương | ươn ương |
| 1 | 16 | `vi-g1-phonics-b74` — oa oe | oa oe |
| 1 | 16 | `vi-g1-phonics-b75` — Ôn tập và kể chuyện | ươc ươt; ươm ươp; ươn ương; oa oe |
| 1 | 17 | `vi-g1-phonics-b76` — oan oăn oat oăt | oan oăn oat oăt |
| 1 | 17 | `vi-g1-phonics-b77` — oai uê uy | oai uê uy |
| 1 | 17 | `vi-g1-phonics-b78` — uân uât | uân uât |
| 1 | 17 | `vi-g1-phonics-b79` — uyên uyêt | uyên uyêt |
| 1 | 17 | `vi-g1-phonics-b80` — Ôn tập và kể chuyện | oan oăn oat oăt; oai uê uy; uân uât; uyên uyêt |
| 1 | 18 | `vi-g1-phonics-b81` — Ôn tập | oan oăn oat oăt; oai uê uy; uân uât; uyên uyêt |
| 1 | 18 | `vi-g1-phonics-b82` — Ôn tập | oan oăn oat oăt; oai uê uy; uân uât; uyên uyêt |
| 1 | 18 | `vi-g1-phonics-b83` — Ôn tập | oan oăn oat oăt; oai uê uy; uân uât; uyên uyêt |
| 2 | 19 | `vi-g1-s2-read01` — Tôi là học sinh lớp 1 | Đọc hiểu – Tôi và các bạn |
| 2 | 19 | `vi-g1-s2-read02` — Đôi tai xấu xí | Đọc hiểu – Tôi và các bạn |
| 2 | 19 | `vi-g1-s2-read03` — Bạn của gió | Đọc hiểu – Tôi và các bạn |
| 2 | 20 | `vi-g1-s2-read04` — Giải thưởng tình bạn | Đọc hiểu – Tôi và các bạn |
| 2 | 20 | `vi-g1-s2-read05` — Sinh nhật của voi con | Đọc hiểu – Tôi và các bạn |
| 2 | 21 | `vi-g1-s2-read06` — Nụ hôn trên bàn tay | Đọc hiểu – Mái ấm gia đình |
| 2 | 21 | `vi-g1-s2-read07` — Làm anh | Đọc hiểu – Mái ấm gia đình |
| 2 | 21 | `vi-g1-s2-read08` — Cả nhà đi chơi núi | Đọc hiểu – Mái ấm gia đình |
| 2 | 22 | `vi-g1-s2-read09` — Quạt cho bà ngủ | Đọc hiểu – Mái ấm gia đình |
| 2 | 22 | `vi-g1-s2-read10` — Bữa cơm gia đình | Đọc hiểu – Mái ấm gia đình |
| 2 | 22 | `vi-g1-s2-read11` — Ngôi nhà | Đọc hiểu – Mái ấm gia đình |
| 2 | 23 | `vi-g1-s2-read12` — Tôi đi học | Đọc hiểu – Mái trường mến yêu |
| 2 | 23 | `vi-g1-s2-read13` — Đi học | Đọc hiểu – Mái trường mến yêu |
| 2 | 23 | `vi-g1-s2-read14` — Hoa yêu thương | Đọc hiểu – Mái trường mến yêu |
| 2 | 24 | `vi-g1-s2-read15` — Cây bàng và lớp học | Đọc hiểu – Mái trường mến yêu |
| 2 | 24 | `vi-g1-s2-read16` — Bác trống trường | Đọc hiểu – Mái trường mến yêu |
| 2 | 24 | `vi-g1-s2-read17` — Giờ ra chơi | Đọc hiểu – Mái trường mến yêu |
| 2 | 25 | `vi-g1-s2-read18` — Rửa tay trước khi ăn | Đọc hiểu – Điều em cần biết |
| 2 | 25 | `vi-g1-s2-read19` — Lời chào | Đọc hiểu – Điều em cần biết |
| 2 | 25 | `vi-g1-s2-read20` — Khi mẹ vắng nhà | Đọc hiểu – Điều em cần biết |
| 2 | 26 | `vi-g1-s2-read21` — Nếu không may bị lạc | Đọc hiểu – Điều em cần biết |
| 2 | 26 | `vi-g1-s2-read22` — Đèn giao thông | Đọc hiểu – Điều em cần biết |
| 2 | 27 | `vi-g1-s2-read23` — Kiến và chim bồ câu | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 27 | `vi-g1-s2-read24` — Câu chuyện của rễ | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 27 | `vi-g1-s2-read25` — Câu hỏi của sói | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 28 | `vi-g1-s2-read26` — Chú bé chăn cừu | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 28 | `vi-g1-s2-read27` — Tiếng vọng của núi | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 29 | `vi-g1-s2-read28` — Loài chim của biển cả | Đọc hiểu – Thiên nhiên kì thú |
| 2 | 29 | `vi-g1-s2-read29` — Bảy sắc cầu vồng | Đọc hiểu – Thiên nhiên kì thú |
| 2 | 29 | `vi-g1-s2-read30` — Chúa tể rừng xanh | Đọc hiểu – Thiên nhiên kì thú |
| 2 | 30 | `vi-g1-s2-read31` — Cuộc thi tài năng rừng xanh | Đọc hiểu – Thiên nhiên kì thú |
| 2 | 30 | `vi-g1-s2-read32` — Cây liễu dẻo dai | Đọc hiểu – Thiên nhiên kì thú |
| 2 | 31 | `vi-g1-s2-read33` — Tia nắng đi đâu? | Đọc hiểu – Thế giới trong mắt em |
| 2 | 31 | `vi-g1-s2-read34` — Trong giấc mơ buổi sáng | Đọc hiểu – Thế giới trong mắt em |
| 2 | 31 | `vi-g1-s2-read35` — Ngày mới bắt đầu | Đọc hiểu – Thế giới trong mắt em |
| 2 | 31 | `vi-g1-s2-read36` — Hỏi mẹ | Đọc hiểu – Thế giới trong mắt em |
| 2 | 32 | `vi-g1-s2-read37` — Những cánh cò | Đọc hiểu – Thế giới trong mắt em |
| 2 | 32 | `vi-g1-s2-read38` — Buổi trưa hè | Đọc hiểu – Thế giới trong mắt em |
| 2 | 32 | `vi-g1-s2-read39` — Hoa phượng | Đọc hiểu – Thế giới trong mắt em |
| 2 | 33 | `vi-g1-s2-read40` — Cậu bé thông minh | Đọc hiểu – Đất nước và con người |
| 2 | 33 | `vi-g1-s2-read41` — Lính cứu hoả | Đọc hiểu – Đất nước và con người |
| 2 | 33 | `vi-g1-s2-read42` — Lớn lên bạn làm gì? | Đọc hiểu – Đất nước và con người |
| 2 | 34 | `vi-g1-s2-read43` — Ruộng bậc thang ở Sa Pa | Đọc hiểu – Đất nước và con người |
| 2 | 34 | `vi-g1-s2-read44` — Nhớ ơn | Đọc hiểu – Đất nước và con người |
| 2 | 34 | `vi-g1-s2-read45` — Du lịch biển Việt Nam | Đọc hiểu – Đất nước và con người |

**Chủ đề ứng viên chưa gắn bài (không sinh câu):** Chính tả: âm đầu, dấu thanh và vần đã học (`vi-g1-spelling`); Đọc và viết câu ngắn, dấu chấm (`vi-g1-sentences`).

#### Lớp 2

Nguồn mục lục: [https://www.thaytro.vn/sgk/tieng-viet-2](https://www.thaytro.vn/sgk/tieng-viet-2).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `vi-g2-s1-read01` — Tôi là học sinh lớp 2 | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 1 | `vi-g2-s1-read02` — Ngày hôm qua đâu rồi? | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 2 | `vi-g2-s1-read03` — Niềm vui của Bi và Bống | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 2 | `vi-g2-s1-read04` — Làm việc thật là vui | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 3 | `vi-g2-s1-read05` — Em có xinh không? | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 3 | `vi-g2-s1-read06` — Một giờ học | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 4 | `vi-g2-s1-read07` — Cây xấu hổ | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 4 | `vi-g2-s1-read08` — Cầu thủ dự bị | Đọc hiểu – Em lớn lên từng ngày |
| 1 | 5 | `vi-g2-s1-read09` — Cô giáo lớp em | Đọc hiểu – Đi học vui sao |
| 1 | 5 | `vi-g2-s1-read10` — Thời khóa biểu | Đọc hiểu – Đi học vui sao |
| 1 | 6 | `vi-g2-s1-read11` — Cái trống trường em | Đọc hiểu – Đi học vui sao |
| 1 | 6 | `vi-g2-s1-read12` — Danh sách học sinh | Đọc hiểu – Đi học vui sao |
| 1 | 7 | `vi-g2-s1-read13` — Yêu lắm trường ơi! | Đọc hiểu – Đi học vui sao |
| 1 | 7 | `vi-g2-s1-read14` — Em học vẽ | Đọc hiểu – Đi học vui sao |
| 1 | 8 | `vi-g2-s1-read15` — Cuốn sách của em | Đọc hiểu – Đi học vui sao |
| 1 | 8 | `vi-g2-s1-read16` — Khi trang sách mở ra | Đọc hiểu – Đi học vui sao |
| 1 | 10 | `vi-g2-s1-read17` — Gọi bạn | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 10 | `vi-g2-s1-read18` — Tớ nhớ cậu | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 11 | `vi-g2-s1-read19` — Chữ A và những người bạn | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 11 | `vi-g2-s1-read20` — Nhím nâu kết bạn | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 12 | `vi-g2-s1-read21` — Thả diều | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 12 | `vi-g2-s1-read22` — Tớ là lê-gô | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 13 | `vi-g2-s1-read23` — Rồng rắn lên mây | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 13 | `vi-g2-s1-read24` — Nặn đồ chơi | Đọc hiểu – Niềm vui tuổi thơ |
| 1 | 14 | `vi-g2-s1-read25` — Sự tích hoa tỉ muội | Đọc hiểu – Mái ấm gia đình |
| 1 | 14 | `vi-g2-s1-read26` — Em mang về yêu thương | Đọc hiểu – Mái ấm gia đình |
| 1 | 15 | `vi-g2-s1-read27` — Mẹ | Đọc hiểu – Mái ấm gia đình |
| 1 | 15 | `vi-g2-s1-read28` — Trò chơi của bố | Đọc hiểu – Mái ấm gia đình |
| 1 | 16 | `vi-g2-s1-read29` — Cánh cửa nhớ bà | Đọc hiểu – Mái ấm gia đình |
| 1 | 16 | `vi-g2-s1-read30` — Thương ông | Đọc hiểu – Mái ấm gia đình |
| 1 | 17 | `vi-g2-s1-read31` — Ánh sáng của yêu thương | Đọc hiểu – Mái ấm gia đình |
| 1 | 17 | `vi-g2-s1-read32` — Chơi chong chóng | Đọc hiểu – Mái ấm gia đình |
| 2 | 19 | `vi-g2-s2-read01` — Chuyện bốn mùa | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 19 | `vi-g2-s2-read02` — Mùa nước nổi | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 20 | `vi-g2-s2-read03` — Họa mi hót | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 20 | `vi-g2-s2-read04` — Tết đến rồi | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 21 | `vi-g2-s2-read05` — Giọt nước và biển lớn | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 21 | `vi-g2-s2-read06` — Mùa vàng | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 22 | `vi-g2-s2-read07` — Hạt thóc | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 22 | `vi-g2-s2-read08` — Lũy tre | Đọc hiểu – Vẻ đẹp quanh em |
| 2 | 23 | `vi-g2-s2-read09` — Vè chim | Đọc hiểu – Hành tinh xanh của em |
| 2 | 23 | `vi-g2-s2-read10` — Khủng long | Đọc hiểu – Hành tinh xanh của em |
| 2 | 24 | `vi-g2-s2-read11` — Sự tích cây thì là | Đọc hiểu – Hành tinh xanh của em |
| 2 | 24 | `vi-g2-s2-read12` — Bờ tre đón khách | Đọc hiểu – Hành tinh xanh của em |
| 2 | 25 | `vi-g2-s2-read13` — Tiếng chổi tre | Đọc hiểu – Hành tinh xanh của em |
| 2 | 25 | `vi-g2-s2-read14` — Cỏ non cười rồi | Đọc hiểu – Hành tinh xanh của em |
| 2 | 26 | `vi-g2-s2-read15` — Những con sao biển | Đọc hiểu – Hành tinh xanh của em |
| 2 | 26 | `vi-g2-s2-read16` — Tạm biệt cánh cam | Đọc hiểu – Hành tinh xanh của em |
| 2 | 28 | `vi-g2-s2-read17` — Những cách chào độc đáo | Đọc hiểu – Giao tiếp và kết nối |
| 2 | 28 | `vi-g2-s2-read18` — Thư viện biết đi | Đọc hiểu – Giao tiếp và kết nối |
| 2 | 29 | `vi-g2-s2-read19` — Cảm ơn anh hà mã | Đọc hiểu – Giao tiếp và kết nối |
| 2 | 29 | `vi-g2-s2-read20` — Từ chú bồ câu đến in-tơ-nét | Đọc hiểu – Giao tiếp và kết nối |
| 2 | 30 | `vi-g2-s2-read21` — Mai An Tiêm | Đọc hiểu – Con người Việt Nam |
| 2 | 30 | `vi-g2-s2-read22` — Thư gửi bố ngoài đảo | Đọc hiểu – Con người Việt Nam |
| 2 | 31 | `vi-g2-s2-read23` — Bóp nát quả cam | Đọc hiểu – Con người Việt Nam |
| 2 | 31 | `vi-g2-s2-read24` — Chiếc rễ đa tròn | Đọc hiểu – Con người Việt Nam |
| 2 | 32 | `vi-g2-s2-read25` — Đất nước chúng mình | Đọc hiểu – Việt Nam quê hương em |
| 2 | 32 | `vi-g2-s2-read26` — Trên các miền đất nước | Đọc hiểu – Việt Nam quê hương em |
| 2 | 33 | `vi-g2-s2-read27` — Chuyện quả bầu | Đọc hiểu – Việt Nam quê hương em |
| 2 | 33 | `vi-g2-s2-read28` — Khám phá đáy biển ở Trường Sa | Đọc hiểu – Việt Nam quê hương em |
| 2 | 34 | `vi-g2-s2-read29` — Hồ Gươm | Đọc hiểu – Việt Nam quê hương em |
| 2 | 34 | `vi-g2-s2-read30` — Cánh đồng quê em | Đọc hiểu – Việt Nam quê hương em |

**Chủ đề ứng viên chưa gắn bài (không sinh câu):** Chính tả: phụ âm đầu, vần, dấu thanh (`vi-g2-spelling`); Từ chỉ sự vật, hoạt động, đặc điểm (`vi-g2-word-objects`); Câu giới thiệu, nêu hoạt động, nêu đặc điểm (`vi-g2-sentence-types`); Dấu chấm, dấu hỏi, dấu chấm than, dấu phẩy theo bài (`vi-g2-punctuation`); Viết câu và đoạn ngắn theo gợi ý (`vi-g2-writing`).

#### Lớp 3

Nguồn mục lục: [https://m.loigiaihay.com/tieng-viet-3-ket-noi-tri-thuc-c847.html](https://m.loigiaihay.com/tieng-viet-3-ket-noi-tri-thuc-c847.html).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `vi-g3-s1-read01` — Ngày gặp lại | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 1 | `vi-g3-s1-read02` — Về thăm quê | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 2 | `vi-g3-s1-read03` — Cánh rừng trong nắng | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 2 | `vi-g3-s1-read04` — Lần đầu ra biển | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 3 | `vi-g3-s1-read05` — Nhật kí tập bơi | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 3 | `vi-g3-s1-read06` — Tập nấu ăn | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 4 | `vi-g3-s1-read07` — Mùa hè lấp lánh | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 4 | `vi-g3-s1-read08` — Tạm biệt mùa hè | Đọc hiểu – Những trải nghiệm thú vị |
| 1 | 5 | `vi-g3-s1-read09` — Đi học vui sao | Đọc hiểu – Cổng trường rộng mở |
| 1 | 5 | `vi-g3-s1-read10` — Con đường đến trường | Đọc hiểu – Cổng trường rộng mở |
| 1 | 6 | `vi-g3-s1-read11` — Lời giải toán đặc biệt | Đọc hiểu – Cổng trường rộng mở |
| 1 | 6 | `vi-g3-s1-read12` — Bài tập làm văn | Đọc hiểu – Cổng trường rộng mở |
| 1 | 7 | `vi-g3-s1-read13` — Bàn tay cô giáo | Đọc hiểu – Cổng trường rộng mở |
| 1 | 7 | `vi-g3-s1-read14` — Cuộc họp của chữ viết | Đọc hiểu – Cổng trường rộng mở |
| 1 | 8 | `vi-g3-s1-read15` — Thư viện | Đọc hiểu – Cổng trường rộng mở |
| 1 | 8 | `vi-g3-s1-read16` — Ngày em vào Đội | Đọc hiểu – Cổng trường rộng mở |
| 1 | 10 | `vi-g3-s1-read17` — Ngưỡng cửa | Đọc hiểu – Mái nhà yêu thương |
| 1 | 10 | `vi-g3-s1-read18` — Món quà đặc biệt | Đọc hiểu – Mái nhà yêu thương |
| 1 | 11 | `vi-g3-s1-read19` — Khi cả nhà bé tí | Đọc hiểu – Mái nhà yêu thương |
| 1 | 11 | `vi-g3-s1-read20` — Trò chuyện cùng mẹ | Đọc hiểu – Mái nhà yêu thương |
| 1 | 12 | `vi-g3-s1-read21` — Tia nắng bé nhỏ | Đọc hiểu – Mái nhà yêu thương |
| 1 | 12 | `vi-g3-s1-read22` — Để cháu nắm tay ông | Đọc hiểu – Mái nhà yêu thương |
| 1 | 13 | `vi-g3-s1-read23` — Tôi yêu em tôi | Đọc hiểu – Mái nhà yêu thương |
| 1 | 13 | `vi-g3-s1-read24` — Bạn nhỏ trong nhà | Đọc hiểu – Mái nhà yêu thương |
| 1 | 14 | `vi-g3-s1-read25` — Những bậc đá chạm mây | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 14 | `vi-g3-s1-read26` — Đi tìm mặt trời | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 15 | `vi-g3-s1-read27` — Những chiếc áo ấm | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 15 | `vi-g3-s1-read28` — Con đường của bé | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 16 | `vi-g3-s1-read29` — Ngôi nhà trong cỏ | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 16 | `vi-g3-s1-read30` — Những ngọn hải đăng | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 17 | `vi-g3-s1-read31` — Người làm đồ chơi | Đọc hiểu – Cộng đồng gắn bó |
| 1 | 17 | `vi-g3-s1-read32` — Cây bút thần | Đọc hiểu – Cộng đồng gắn bó |
| 2 | 19 | `vi-g3-s2-read01` — Bầu trời | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 19 | `vi-g3-s2-read02` — Mưa | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 20 | `vi-g3-s2-read03` — Cóc kiện Trời | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 20 | `vi-g3-s2-read04` — Những cái tên đáng yêu | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 21 | `vi-g3-s2-read05` — Ngày hội rừng xanh | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 21 | `vi-g3-s2-read06` — Cây gạo | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 22 | `vi-g3-s2-read07` — Mặt trời xanh của tôi | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 22 | `vi-g3-s2-read08` — Bầy voi rừng Trường Sơn | Đọc hiểu – Những sắc màu thiên nhiên |
| 2 | 23 | `vi-g3-s2-read09` — Lời kêu gọi toàn dân tập thể dục | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 23 | `vi-g3-s2-read10` — Quả hồng của thỏ con | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 24 | `vi-g3-s2-read11` — Chuyện bên cửa sổ | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 24 | `vi-g3-s2-read12` — Tay trái và tay phải | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 25 | `vi-g3-s2-read13` — Mèo đi câu cá | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 25 | `vi-g3-s2-read14` — Học nghề | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 26 | `vi-g3-s2-read15` — Ngày như thế nào là đẹp? | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 26 | `vi-g3-s2-read16` — A lô, tớ đây | Đọc hiểu – Bài học từ cuộc sống |
| 2 | 28 | `vi-g3-s2-read17` — Đất nước là gì? | Đọc hiểu – Đất nước ngàn năm |
| 2 | 28 | `vi-g3-s2-read18` — Núi quê tôi | Đọc hiểu – Đất nước ngàn năm |
| 2 | 29 | `vi-g3-s2-read19` — Sông Hương | Đọc hiểu – Đất nước ngàn năm |
| 2 | 29 | `vi-g3-s2-read20` — Tiếng nước mình | Đọc hiểu – Đất nước ngàn năm |
| 2 | 30 | `vi-g3-s2-read21` — Nhà rông | Đọc hiểu – Đất nước ngàn năm |
| 2 | 30 | `vi-g3-s2-read22` — Sự tích ông Đùng, bà Đùng | Đọc hiểu – Đất nước ngàn năm |
| 2 | 31 | `vi-g3-s2-read23` — Hai Bà Trưng | Đọc hiểu – Đất nước ngàn năm |
| 2 | 31 | `vi-g3-s2-read24` — Cùng Bác qua suối | Đọc hiểu – Đất nước ngàn năm |
| 2 | 32 | `vi-g3-s2-read25` — Ngọn lửa Ô-lim-pích | Đọc hiểu – Trái Đất của chúng mình |
| 2 | 32 | `vi-g3-s2-read26` — Rô-bốt ở quanh ta | Đọc hiểu – Trái Đất của chúng mình |
| 2 | 33 | `vi-g3-s2-read27` — Thư của ông Trái Đất gửi các bạn nhỏ | Đọc hiểu – Trái Đất của chúng mình |
| 2 | 33 | `vi-g3-s2-read28` — Những điều nhỏ tớ làm cho Trái Đất | Đọc hiểu – Trái Đất của chúng mình |
| 2 | 34 | `vi-g3-s2-read29` — Bác sĩ Y-éc-xanh | Đọc hiểu – Trái Đất của chúng mình |
| 2 | 34 | `vi-g3-s2-read30` — Một mái nhà chung | Đọc hiểu – Trái Đất của chúng mình |

**Chủ đề ứng viên chưa gắn bài (không sinh câu):** Chính tả: âm đầu, vần và dấu thanh (`vi-g3-spelling`); Từ chỉ sự vật, hoạt động, đặc điểm (`vi-g3-word-classes`); Câu, thành phần trả lời Ai? Làm gì? Thế nào? (`vi-g3-sentence`); Dấu câu và câu hỏi (`vi-g3-punctuation`); So sánh (`vi-g3-comparison`); Từ có nghĩa giống/gần nhau, trái ngược nhau (`vi-g3-syn-ant`); Viết đoạn kể, tả, nêu tình cảm (`vi-g3-writing`).

#### Lớp 4

Nguồn mục lục: [https://www.thaytro.vn/sgk/tieng-viet-4](https://www.thaytro.vn/sgk/tieng-viet-4).
 Nguồn thành phần luyện từ và câu: [https://www.vietjack.com/tieng-viet-4-kn/luyen-tu-va-cau-lop-4-ket-noi-tri-thuc.jsp](https://www.vietjack.com/tieng-viet-4-kn/luyen-tu-va-cau-lop-4-ket-noi-tri-thuc.jsp).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `vi-g4-s1-read01` — Điều kì diệu | Đọc hiểu – Mỗi người một vẻ; Danh từ |
| 1 | 1 | `vi-g4-s1-read02` — Thi nhạc | Đọc hiểu – Mỗi người một vẻ |
| 1 | 2 | `vi-g4-s1-read03` — Anh em sinh đôi | Đọc hiểu – Mỗi người một vẻ; Danh từ chung, danh từ riêng |
| 1 | 2 | `vi-g4-s1-read04` — Công chúa và người dẫn chuyện | Đọc hiểu – Mỗi người một vẻ |
| 1 | 3 | `vi-g4-s1-read05` — Thằn lằn xanh và tắc kè | Đọc hiểu – Mỗi người một vẻ; Luyện tập về danh từ |
| 1 | 3 | `vi-g4-s1-read06` — Nghệ sĩ trống | Đọc hiểu – Mỗi người một vẻ |
| 1 | 4 | `vi-g4-s1-read07` — Những bức chân dung | Đọc hiểu – Mỗi người một vẻ; Viết tên cơ quan, tổ chức |
| 1 | 4 | `vi-g4-s1-read08` — Đò ngang | Đọc hiểu – Mỗi người một vẻ |
| 1 | 5 | `vi-g4-s1-read09` — Bầu trời trong quả trứng | Đọc hiểu – Trải nghiệm và khám phá; Động từ |
| 1 | 5 | `vi-g4-s1-read10` — Tiếng nói của cỏ cây | Đọc hiểu – Trải nghiệm và khám phá |
| 1 | 6 | `vi-g4-s1-read11` — Tập làm văn | Đọc hiểu – Trải nghiệm và khám phá; Luyện tập về động từ |
| 1 | 6 | `vi-g4-s1-read12` — Nhà phát minh 6 tuổi | Đọc hiểu – Trải nghiệm và khám phá |
| 1 | 7 | `vi-g4-s1-read13` — Con vẹt xanh | Đọc hiểu – Trải nghiệm và khám phá; Luyện tập về động từ |
| 1 | 7 | `vi-g4-s1-read14` — Chân trời cuối phố | Đọc hiểu – Trải nghiệm và khám phá |
| 1 | 8 | `vi-g4-s1-read15` — Gặt chữ trên non | Đọc hiểu – Trải nghiệm và khám phá; Sử dụng từ điển |
| 1 | 8 | `vi-g4-s1-read16` — Trước ngày xa quê | Đọc hiểu – Trải nghiệm và khám phá |
| 1 | 10 | `vi-g4-s1-read17` — Vẽ màu | Đọc hiểu – Niềm vui sáng tạo; Nhân hoá |
| 1 | 10 | `vi-g4-s1-read18` — Đồng cỏ nở hoa | Đọc hiểu – Niềm vui sáng tạo |
| 1 | 11 | `vi-g4-s1-read19` — Thanh âm của núi | Đọc hiểu – Niềm vui sáng tạo; Luyện tập về nhân hoá |
| 1 | 11 | `vi-g4-s1-read20` — Bầu trời mùa thu | Đọc hiểu – Niềm vui sáng tạo |
| 1 | 12 | `vi-g4-s1-read21` — Làm thỏ con bằng giấy | Đọc hiểu – Niềm vui sáng tạo; Tính từ |
| 1 | 12 | `vi-g4-s1-read22` — Bức tường có nhiều phép lạ | Đọc hiểu – Niềm vui sáng tạo |
| 1 | 13 | `vi-g4-s1-read23` — Bét-tô-ven và Bản xô-nát Ánh trăng | Đọc hiểu – Niềm vui sáng tạo; Luyện tập về tính từ |
| 1 | 13 | `vi-g4-s1-read24` — Người tìm đường lên các vì sao | Đọc hiểu – Niềm vui sáng tạo |
| 1 | 14 | `vi-g4-s1-read25` — Bay cùng ước mơ | Đọc hiểu – Chắp cánh ước mơ; Luyện tập về tính từ |
| 1 | 14 | `vi-g4-s1-read26` — Con trai người làm vườn | Đọc hiểu – Chắp cánh ước mơ |
| 1 | 15 | `vi-g4-s1-read27` — Nếu em có một khu vườn | Đọc hiểu – Chắp cánh ước mơ; Dấu gạch ngang |
| 1 | 15 | `vi-g4-s1-read28` — Bốn mùa mơ ước | Đọc hiểu – Chắp cánh ước mơ |
| 1 | 16 | `vi-g4-s1-read29` — Ở vương quốc tương lai | Đọc hiểu – Chắp cánh ước mơ; Luyện tập về dấu gạch ngang |
| 1 | 16 | `vi-g4-s1-read30` — Cánh chim nhỏ | Đọc hiểu – Chắp cánh ước mơ |
| 1 | 17 | `vi-g4-s1-read31` — Nếu chúng mình có phép lạ | Đọc hiểu – Chắp cánh ước mơ; Luyện tập về danh từ, động từ, tính từ |
| 1 | 17 | `vi-g4-s1-read32` — Anh Ba | Đọc hiểu – Chắp cánh ước mơ |
| 2 | 19 | `vi-g4-s2-read01` — Hải Thượng Lãn Ông | Đọc hiểu – Sống để yêu thương; Câu |
| 2 | 19 | `vi-g4-s2-read02` — Vệt phấn trên mặt bàn | Đọc hiểu – Sống để yêu thương |
| 2 | 20 | `vi-g4-s2-read03` — Ông bụt đã đến | Đọc hiểu – Sống để yêu thương; Hai thành phần chính của câu |
| 2 | 20 | `vi-g4-s2-read04` — Quả ngọt cuối mùa | Đọc hiểu – Sống để yêu thương |
| 2 | 21 | `vi-g4-s2-read05` — Tờ báo tường của tôi | Đọc hiểu – Sống để yêu thương; Chủ ngữ |
| 2 | 21 | `vi-g4-s2-read06` — Tiếng ru | Đọc hiểu – Sống để yêu thương |
| 2 | 22 | `vi-g4-s2-read07` — Con muốn làm một cái cây | Đọc hiểu – Sống để yêu thương; Vị ngữ |
| 2 | 22 | `vi-g4-s2-read08` — Trên khóm tre đầu ngõ | Đọc hiểu – Sống để yêu thương |
| 2 | 23 | `vi-g4-s2-read09` — Sự tích con Rồng cháu Tiên | Đọc hiểu – Uống nước nhớ nguồn; Luyện tập về hai thành phần chính của câu |
| 2 | 23 | `vi-g4-s2-read10` — Cảm xúc Trường Sa | Đọc hiểu – Uống nước nhớ nguồn |
| 2 | 24 | `vi-g4-s2-read11` — Sáng tháng Năm | Đọc hiểu – Uống nước nhớ nguồn; Trạng ngữ |
| 2 | 24 | `vi-g4-s2-read12` — Chàng trai làng Phù Ủng | Đọc hiểu – Uống nước nhớ nguồn |
| 2 | 25 | `vi-g4-s2-read13` — Vườn của ông tôi | Đọc hiểu – Uống nước nhớ nguồn; Trạng ngữ chỉ thời gian, nơi chốn |
| 2 | 25 | `vi-g4-s2-read14` — Trong lời mẹ hát | Đọc hiểu – Uống nước nhớ nguồn |
| 2 | 26 | `vi-g4-s2-read15` — Người thầy đầu tiên của bố tôi | Đọc hiểu – Uống nước nhớ nguồn; Trạng ngữ chỉ nguyên nhân, mục đích |
| 2 | 26 | `vi-g4-s2-read16` — Ngựa biên phòng | Đọc hiểu – Uống nước nhớ nguồn |
| 2 | 28 | `vi-g4-s2-read17` — Cây đa quê hương | Đọc hiểu – Quê hương trong tôi; Trạng ngữ chỉ phương tiện |
| 2 | 28 | `vi-g4-s2-read18` — Bước mùa xuân | Đọc hiểu – Quê hương trong tôi |
| 2 | 29 | `vi-g4-s2-read19` — Đi hội chùa Hương | Đọc hiểu – Quê hương trong tôi; Dấu ngoặc kép |
| 2 | 29 | `vi-g4-s2-read20` — Chiều ngoại ô | Đọc hiểu – Quê hương trong tôi |
| 2 | 30 | `vi-g4-s2-read21` — Những cánh buồm | Đọc hiểu – Quê hương trong tôi; Dấu ngoặc đơn |
| 2 | 30 | `vi-g4-s2-read22` — Cái cầu | Đọc hiểu – Quê hương trong tôi |
| 2 | 31 | `vi-g4-s2-read23` — Đường đi Sa Pa | Đọc hiểu – Quê hương trong tôi; Viết tên cơ quan, tổ chức |
| 2 | 31 | `vi-g4-s2-read24` — Quê ngoại | Đọc hiểu – Quê hương trong tôi |
| 2 | 32 | `vi-g4-s2-read25` — Khu bảo tồn động vật hoang dã Ngô-rông-gô-rô | Đọc hiểu – Vì một thế giới bình yên; Lựa chọn từ ngữ |
| 2 | 32 | `vi-g4-s2-read26` — Ngôi nhà của yêu thương | Đọc hiểu – Vì một thế giới bình yên |
| 2 | 33 | `vi-g4-s2-read27` — Băng tan | Đọc hiểu – Vì một thế giới bình yên; Luyện tập về lựa chọn từ ngữ |
| 2 | 33 | `vi-g4-s2-read28` — Chuyến du lịch thú vị | Đọc hiểu – Vì một thế giới bình yên |
| 2 | 34 | `vi-g4-s2-read29` — Lễ hội ở Nhật Bản | Đọc hiểu – Vì một thế giới bình yên; Luyện tập về dấu câu |
| 2 | 34 | `vi-g4-s2-read30` — Ngày hội | Đọc hiểu – Vì một thế giới bình yên |

**Chủ đề ứng viên chưa gắn bài (không sinh câu):** Chính tả và viết hoa (`vi-g4-spelling`); Từ trái nghĩa – ôn kiến thức đã học, không khẳng định là bài mới lớp 4 (`vi-g4-antonyms-review`); Viết bài kể, miêu tả, đoạn nêu ý kiến (`vi-g4-writing`).

#### Lớp 5

Nguồn mục lục: [https://www.thaytro.vn/sgk/tieng-viet-5](https://www.thaytro.vn/sgk/tieng-viet-5).
 Nguồn thành phần luyện từ và câu: [https://www.vietjack.com/tieng-viet-5-kn/luyen-tu-va-cau-lop-5-ket-noi-tri-thuc.jsp](https://www.vietjack.com/tieng-viet-5-kn/luyen-tu-va-cau-lop-5-ket-noi-tri-thuc.jsp).

| HK | Tuần ≈ | Bài/unit (tên tham chiếu) | Chủ đề kiến thức |
|---:|---:|---|---|
| 1 | 1 | `vi-g5-s1-read01` — Thanh âm của gió | Đọc hiểu – Thế giới tuổi thơ; Luyện tập về danh từ, động từ, tính từ |
| 1 | 1 | `vi-g5-s1-read02` — Cánh đồng hoa | Đọc hiểu – Thế giới tuổi thơ |
| 1 | 2 | `vi-g5-s1-read03` — Tuổi Ngựa | Đọc hiểu – Thế giới tuổi thơ; Đại từ |
| 1 | 2 | `vi-g5-s1-read04` — Bến sông tuổi thơ | Đọc hiểu – Thế giới tuổi thơ |
| 1 | 3 | `vi-g5-s1-read05` — Tiếng hạt nảy mầm | Đọc hiểu – Thế giới tuổi thơ; Luyện tập về đại từ |
| 1 | 3 | `vi-g5-s1-read06` — Ngôi sao sân cỏ | Đọc hiểu – Thế giới tuổi thơ |
| 1 | 4 | `vi-g5-s1-read07` — Bộ sưu tập độc đáo | Đọc hiểu – Thế giới tuổi thơ; Luyện tập về đại từ |
| 1 | 4 | `vi-g5-s1-read08` — Hành tinh kì lạ | Đọc hiểu – Thế giới tuổi thơ |
| 1 | 5 | `vi-g5-s1-read09` — Trước cổng trời | Đọc hiểu – Thiên nhiên kì thú; Từ đồng nghĩa |
| 1 | 5 | `vi-g5-s1-read10` — Kì diệu rừng xanh | Đọc hiểu – Thiên nhiên kì thú |
| 1 | 6 | `vi-g5-s1-read11` — Hang Sơn Đoòng – những điều kì thú | Đọc hiểu – Thiên nhiên kì thú; Luyện tập về từ đồng nghĩa |
| 1 | 6 | `vi-g5-s1-read12` — Những hòn đảo trên vịnh Hạ Long | Đọc hiểu – Thiên nhiên kì thú |
| 1 | 7 | `vi-g5-s1-read13` — Mầm non | Đọc hiểu – Thiên nhiên kì thú; Từ đa nghĩa |
| 1 | 7 | `vi-g5-s1-read14` — Những ngọn núi nóng rẫy | Đọc hiểu – Thiên nhiên kì thú |
| 1 | 8 | `vi-g5-s1-read15` — Bài ca về mặt trời | Đọc hiểu – Thiên nhiên kì thú; Luyện tập về từ đa nghĩa |
| 1 | 8 | `vi-g5-s1-read16` — Xin chào, Xa-ha-ra | Đọc hiểu – Thiên nhiên kì thú |
| 1 | 10 | `vi-g5-s1-read17` — Thư gửi các học sinh | Đọc hiểu – Trên con đường học tập; Sử dụng từ điển |
| 1 | 10 | `vi-g5-s1-read18` — Tấm gương tự học | Đọc hiểu – Trên con đường học tập |
| 1 | 11 | `vi-g5-s1-read19` — Trải nghiệm để sáng tạo | Đọc hiểu – Trên con đường học tập; Luyện tập sử dụng từ điển |
| 1 | 11 | `vi-g5-s1-read20` — Khổ luyện thành tài | Đọc hiểu – Trên con đường học tập |
| 1 | 12 | `vi-g5-s1-read21` — Thế giới trong trang sách | Đọc hiểu – Trên con đường học tập; Dấu gạch ngang |
| 1 | 12 | `vi-g5-s1-read22` — Từ những câu chuyện ấu thơ | Đọc hiểu – Trên con đường học tập |
| 1 | 13 | `vi-g5-s1-read23` — Giới thiệu sách Dế Mèn phiêu lưu kí | Đọc hiểu – Trên con đường học tập; Luyện tập về dấu gạch ngang |
| 1 | 13 | `vi-g5-s1-read24` — Tinh thần học tập của nhà Phi-lít | Đọc hiểu – Trên con đường học tập |
| 1 | 14 | `vi-g5-s1-read25` — Tiếng đàn ba-la-lai-ca trên sông Đà | Đọc hiểu – Nghệ thuật muôn màu; Điệp từ, điệp ngữ |
| 1 | 14 | `vi-g5-s1-read26` — Trí tưởng tượng phong phú | Đọc hiểu – Nghệ thuật muôn màu |
| 1 | 15 | `vi-g5-s1-read27` — Tranh làng Hồ | Đọc hiểu – Nghệ thuật muôn màu; Luyện tập về điệp từ, điệp ngữ |
| 1 | 15 | `vi-g5-s1-read28` — Tập hát quan họ | Đọc hiểu – Nghệ thuật muôn màu |
| 1 | 16 | `vi-g5-s1-read29` — Phim hoạt hình Chú ốc sên bay | Đọc hiểu – Nghệ thuật muôn màu; Kết từ |
| 1 | 16 | `vi-g5-s1-read30` — Nghệ thuật múa ba lê | Đọc hiểu – Nghệ thuật muôn màu |
| 1 | 17 | `vi-g5-s1-read31` — Một ngôi chùa độc đáo | Đọc hiểu – Nghệ thuật muôn màu; Luyện tập về kết từ |
| 1 | 17 | `vi-g5-s1-read32` — Sự tích chú Tễu | Đọc hiểu – Nghệ thuật muôn màu |
| 2 | 19 | `vi-g5-s2-read01` — Tiếng hát của người đá | Đọc hiểu – Vẻ đẹp cuộc sống; Câu đơn và câu ghép |
| 2 | 19 | `vi-g5-s2-read02` — Khúc hát ru những em bé lớn trên lưng mẹ | Đọc hiểu – Vẻ đẹp cuộc sống |
| 2 | 20 | `vi-g5-s2-read03` — Hạt gạo làng ta | Đọc hiểu – Vẻ đẹp cuộc sống; Cách nối các vế câu ghép |
| 2 | 20 | `vi-g5-s2-read04` — Hộp quà màu thiên thanh | Đọc hiểu – Vẻ đẹp cuộc sống |
| 2 | 21 | `vi-g5-s2-read05` — Giỏ hoa tháng Năm | Đọc hiểu – Vẻ đẹp cuộc sống; Cách nối các vế câu ghép |
| 2 | 21 | `vi-g5-s2-read06` — Thư của bố | Đọc hiểu – Vẻ đẹp cuộc sống |
| 2 | 22 | `vi-g5-s2-read07` — Đoàn thuyền đánh cá | Đọc hiểu – Vẻ đẹp cuộc sống; Luyện tập về câu ghép |
| 2 | 22 | `vi-g5-s2-read08` — Khu rừng của Mát | Đọc hiểu – Vẻ đẹp cuộc sống |
| 2 | 23 | `vi-g5-s2-read09` — Hội thổi cơm thi ở Đồng Vân | Đọc hiểu – Hương sắc trăm miền; Liên kết câu bằng cách lặp từ ngữ |
| 2 | 23 | `vi-g5-s2-read10` — Những búp chè trên cây cổ thụ | Đọc hiểu – Hương sắc trăm miền |
| 2 | 24 | `vi-g5-s2-read11` — Hương cốm mùa thu | Đọc hiểu – Hương sắc trăm miền; Liên kết câu bằng từ ngữ nối |
| 2 | 24 | `vi-g5-s2-read12` — Vũ điệu trên nền thổ cẩm | Đọc hiểu – Hương sắc trăm miền |
| 2 | 25 | `vi-g5-s2-read13` — Đàn t'rưng – tiếng ca đại ngàn | Đọc hiểu – Hương sắc trăm miền; Liên kết câu bằng cách thay thế từ ngữ |
| 2 | 25 | `vi-g5-s2-read14` — Đường quê Đồng Tháp Mười | Đọc hiểu – Hương sắc trăm miền |
| 2 | 26 | `vi-g5-s2-read15` — Xuồng ba lá quê tôi | Đọc hiểu – Hương sắc trăm miền; Luyện tập về liên kết câu |
| 2 | 26 | `vi-g5-s2-read16` — Về thăm Đất Mũi | Đọc hiểu – Hương sắc trăm miền |
| 2 | 28 | `vi-g5-s2-read17` — Nghìn năm văn hiến | Đọc hiểu – Tiếp bước cha ông; Luyện tập về đại từ và kết từ |
| 2 | 28 | `vi-g5-s2-read18` — Người thầy của muôn đời | Đọc hiểu – Tiếp bước cha ông |
| 2 | 29 | `vi-g5-s2-read19` — Danh y Tuệ Tĩnh | Đọc hiểu – Tiếp bước cha ông; Luyện tập về từ đồng nghĩa, từ đa nghĩa |
| 2 | 29 | `vi-g5-s2-read20` — Cụ Đồ Chiểu | Đọc hiểu – Tiếp bước cha ông |
| 2 | 30 | `vi-g5-s2-read21` — Anh hùng Lao động Trần Đại Nghĩa | Đọc hiểu – Tiếp bước cha ông; Luyện tập về câu ghép |
| 2 | 30 | `vi-g5-s2-read22` — Bộ đội về làng | Đọc hiểu – Tiếp bước cha ông |
| 2 | 31 | `vi-g5-s2-read23` — Về ngôi nhà đang xây | Đọc hiểu – Tiếp bước cha ông; Luyện tập về dấu gạch ngang |
| 2 | 31 | `vi-g5-s2-read24` — Việt Nam quê hương ta | Đọc hiểu – Tiếp bước cha ông |
| 2 | 32 | `vi-g5-s2-read25` — Bài ca trái đất | Đọc hiểu – Thế giới của chúng ta; Viết tên người, tên địa lí nước ngoài |
| 2 | 32 | `vi-g5-s2-read26` — Những con hạc giấy | Đọc hiểu – Thế giới của chúng ta |
| 2 | 33 | `vi-g5-s2-read27` — Một người hùng thầm lặng | Đọc hiểu – Thế giới của chúng ta; Viết hoa danh từ chung thể hiện sự tôn trọng đặc biệt |
| 2 | 33 | `vi-g5-s2-read28` — Giờ Trái Đất | Đọc hiểu – Thế giới của chúng ta |
| 2 | 34 | `vi-g5-s2-read29` — Điện thoại di động | Đọc hiểu – Thế giới của chúng ta; Luyện tập về liên kết câu |
| 2 | 34 | `vi-g5-s2-read30` — Thành phố thông minh Mát-xđa | Đọc hiểu – Thế giới của chúng ta |

**Chủ đề ứng viên chưa gắn bài (không sinh câu):** Chính tả và viết hoa (`vi-g5-spelling`); Từ trái nghĩa – ôn tập, đối chiếu với từ đồng nghĩa (`vi-g5-antonyms-review`); Viết bài miêu tả, kể chuyện, nêu ý kiến (`vi-g5-writing`).

## 5. Câu mẫu tự viết để duyệt

**Phạm vi thực tế:** 33 chủ đề × 3 cấp độ × 3 câu = 297 mẫu. Còn 726 chủ đề chưa có bộ 9 mẫu. Không xem đây là hoàn tất bước 2.

Kí hiệu [Audio], [Hình], [Tranh] mô tả tài nguyên cần tự tạo, chưa phải chức năng hiện có. Các mẫu dùng dạng hỏi–đáp mục tiêu để duyệt ý tưởng, không phải bộ trắc nghiệm 4 lựa chọn đã sẵn sàng chạy.

### `math-g1-num5` – Số đến 5

**medium**

1. [Hình: 3 quả táo] Chọn số chỉ số quả. **Đáp án:** 3.
2. [Hình: 5 chấm tròn] Chọn số đúng. **Đáp án:** 5.
3. Đĩa không có quả nào. Có bao nhiêu quả? **Đáp án:** 0.

**hard**

1. Có 4 chấm (hình minh họa: 3 chấm đỏ và 1 chấm xanh). Có tất cả mấy chấm? **Đáp án:** 4.
2. Chọn số chỉ nhóm có 2 vật trong hình. **Đáp án:** 2.
3. Có 1 chấm đỏ và 3 chấm xanh. Đếm tất cả. **Đáp án:** 4.

**very-hard**

1. Chọn nhóm có đúng 5 vật, trong đó 2 vật màu đỏ (hình tự tạo). **Đáp án:** nhóm 5 vật có 2 đỏ.
2. Tìm số lớn hơn 2 và nhỏ hơn 4. **Đáp án:** 3.
3. Chọn cách xếp 4 vật vào hai hàng, mỗi hàng 2 vật (hình). **Đáp án:** hình 2 và 2.

### `math-g1-num10` – Số đến 10

**medium**

1. Đếm 7 con cá (hình). **Đáp án:** 7.
2. Số nào chỉ 9 chấm (hình)? **Đáp án:** 9.
3. Chọn số mười. **Đáp án:** 10.

**hard**

1. Chọn nhóm có đúng 6 vật (hình). **Đáp án:** nhóm 6.
2. Đếm 4 bút đỏ và 4 bút xanh. **Đáp án:** 8.
3. Chọn nhóm có 10 vật trong các hình 8,9,10,7. **Đáp án:** nhóm 10.

**very-hard**

1. Tìm số liền trước 10 trong dãy có 8,9,10. **Đáp án:** 9.
2. Chọn nhóm 8 vật có đúng 3 vật xanh (hình). **Đáp án:** nhóm 8 có 3 xanh.
3. Tìm số ở giữa 6 và 8 trên dãy số cho sẵn. **Đáp án:** 7.

### `math-g1-num100` – Số đến 100

**medium**

1. Số mười hai viết thế nào? **Đáp án:** 12.
2. Hai bó chục và 4 que rời biểu thị số nào? **Đáp án:** 24.
3. Số năm mươi viết thế nào? **Đáp án:** 50.

**hard**

1. 1 bó chục và 9 que rời là số nào? **Đáp án:** 19.
2. Số 70 có mấy chục? **Đáp án:** 7.
3. 6 chục và 3 đơn vị là số nào? **Đáp án:** 63.

**very-hard**

1. Số có 4 chục và số đơn vị bằng 0 là số nào? **Đáp án:** 40.
2. Số có 8 chục, chữ số đơn vị là 5. **Đáp án:** 85.
3. Chọn số có 1 chục và 6 đơn vị trong các số 61, 16, 60, 10. **Đáp án:** 16.

### `math-g1-add21` – Cộng số có hai chữ số với số có một chữ số, không nhớ/mượn, kết quả 0–100

**medium**

1. 23 + 4 = ? **Đáp án:** 27.
2. 41 + 6 = ? **Đáp án:** 47.
3. 70 + 5 = ? **Đáp án:** 75.

**hard**

1. 82 + 7 = ? **Đáp án:** 89.
2. 60 + 9 = ? **Đáp án:** 69.
3. 31 + 8 = ? **Đáp án:** 39.

**very-hard**

1. Có 32 nhãn vở, nhận thêm 6 nhãn. Có bao nhiêu nhãn? **Đáp án:** 38.
2. Có 54 que tính, thêm một số que để được 59. Thêm mấy que? **Đáp án:** 5.
3. Hộp có 76 viên bi, thêm 3 viên. Chọn phép tính đúng. **Đáp án:** 76 + 3.

### `math-g1-sub22` – Trừ số có hai chữ số với số có hai chữ số, không nhớ/mượn, kết quả 0–100

**medium**

1. 46 − 12 = ? **Đáp án:** 34.
2. 68 − 23 = ? **Đáp án:** 45.
3. 75 − 14 = ? **Đáp án:** 61.

**hard**

1. 90 − 40 = ? **Đáp án:** 50.
2. 87 − 67 = ? **Đáp án:** 20.
3. 99 − 89 = ? **Đáp án:** 10.

**very-hard**

1. Có 78 tờ giấy, dùng 25 tờ. Còn mấy tờ? **Đáp án:** 53.
2. Có 65 viên bi, cho đi 23 viên. Còn bao nhiêu? **Đáp án:** 42.
3. Một hộp có 86 bút, lấy ra 34 bút. Chọn phép tính đúng. **Đáp án:** 86 − 34.

### `math-g1-shape1` – Hình phẳng cơ bản

**medium**

1. Chọn hình tròn trong bốn hình phẳng (hình). **Đáp án:** hình tròn.
2. Hình có ba cạnh thẳng (hình) tên gì? **Đáp án:** hình tam giác.
3. Chọn hình vuông trong bốn hình (hình). **Đáp án:** hình vuông.

**hard**

1. Nhận hình vuông đã xoay (hình). **Đáp án:** hình vuông.
2. Mặt đồng hồ tròn giống hình nào? **Đáp án:** hình tròn.
3. Chọn hình chữ nhật có chiều dài khác chiều rộng, đặt nghiêng (hình). **Đáp án:** hình chữ nhật.

**very-hard**

1. Chọn hình có 3 góc và 3 cạnh (hình). **Đáp án:** tam giác.
2. Hình nào không có cạnh thẳng trong nhóm vuông, chữ nhật, tam giác, tròn? **Đáp án:** tròn.
3. Chọn hình có bốn cạnh bằng nhau và các góc vuông (hình trực quan, chưa cần thuật ngữ). **Đáp án:** vuông.

### `math-g1-cm1` – Đo độ dài cm

**medium**

1. Đoạn thẳng từ vạch 0 đến 5 trên thước cm dài bao nhiêu? **Đáp án:** 5 cm.
2. Đoạn từ 0 đến 8 dài bao nhiêu? **Đáp án:** 8 cm.
3. Đo độ dài bút bằng đơn vị nào trong cm, kg, lít, giờ? **Đáp án:** cm.

**hard**

1. Bút A dài 6 cm, bút B dài 9 cm. Bút nào dài hơn? **Đáp án:** B.
2. Chọn đoạn dài 7 cm trên thước có mốc 0 (hình). **Đáp án:** đoạn 7 cm.
3. Đoạn 9 cm hay 4 cm ngắn hơn? **Đáp án:** 4 cm.

**very-hard**

1. Đầu dây ở vạch 2, cuối ở vạch 6. Dài bao nhiêu cm (chỉ sau khi biết trừ)? **Đáp án:** 4 cm.
2. Đầu đoạn ở 3, cuối ở 9. Dài mấy cm? **Đáp án:** 6 cm.
3. Dây A từ 1 đến 6, dây B từ 0 đến 4. Dây nào dài hơn? **Đáp án:** A.

### `math-g1-hour1` – Xem giờ đúng

**medium**

1. Kim phút ở 12, kim giờ ở 7. Mấy giờ? **Đáp án:** 7 giờ.
2. Kim phút ở 12, kim giờ ở 4. **Đáp án:** 4 giờ.
3. Chọn đồng hồ chỉ 9 giờ (hình). **Đáp án:** đồng hồ kim giờ 9, kim phút 12.

**hard**

1. Lan ăn sáng lúc 7 giờ. Chọn đồng hồ đúng (hình). **Đáp án:** 7 giờ.
2. Tập thể dục lúc 6 giờ sáng hay 11 giờ đêm hợp lí hơn theo tranh trời sáng? **Đáp án:** 6 giờ sáng.
3. Tiết học bắt đầu 8 giờ. Chọn đồng hồ (hình). **Đáp án:** 8 giờ.

**very-hard**

1. Cùng buổi sáng, đọc sách 8 giờ và vẽ 9 giờ. Việc nào trước? **Đáp án:** đọc sách.
2. Cùng buổi chiều, chơi 3 giờ, tắm 5 giờ, ăn 6 giờ. Việc ở giữa là gì? **Đáp án:** tắm.
3. Cùng buổi sáng, đồng hồ A chỉ 7 giờ, B chỉ 9 giờ. Đồng hồ nào chỉ lúc muộn hơn? **Đáp án:** B.

### `math-g1-weekday1` – Ngày trong tuần

**medium**

1. Ngày sau thứ Hai là gì? **Đáp án:** thứ Ba.
2. Ngày trước thứ Sáu? **Đáp án:** thứ Năm.
3. Ngày sau thứ Bảy? **Đáp án:** Chủ nhật.

**hard**

1. Sau thứ Ba hai ngày là ngày nào? **Đáp án:** thứ Năm.
2. Trước Chủ nhật hai ngày là ngày nào? **Đáp án:** thứ Sáu.
3. Thứ Tư và thứ Sáu, ngày nào trước? **Đáp án:** thứ Tư.

**very-hard**

1. Lan học vẽ thứ Ba và thứ Năm. Ngày ở giữa là ngày nào? **Đáp án:** thứ Tư.
2. Hôm nay thứ Sáu, ngày mai chơi bóng, ngày sau đó nghỉ. Nghỉ ngày nào? **Đáp án:** Chủ nhật.
3. Trên lịch tuần, ngày trước thứ Hai là ngày nào? **Đáp án:** Chủ nhật.

### `math-g2-carryadd22` – Cộng số có hai chữ số với số có hai chữ số, có nhớ/mượn, kết quả 0–100

**medium**

1. 27 + 15 = ? **Đáp án:** 42.
2. 36 + 28 = ? **Đáp án:** 64.
3. 48 + 14 = ? **Đáp án:** 62.

**hard**

1. 59 + 39 = ? **Đáp án:** 98.
2. 46 + 44 = ? **Đáp án:** 90.
3. 67 + 28 = ? **Đáp án:** 95.

**very-hard**

1. Có 47 cây, trồng thêm 26 cây. Tổng bao nhiêu? **Đáp án:** 73.
2. Lớp A có 38 sách, lớp B 27 sách. Tổng số? **Đáp án:** 65.
3. Một rổ có 29 quả cam và 36 quả táo. Tổng bao nhiêu? **Đáp án:** 65.

### `math-g2-table2mul` – Bảng nhân 2

**medium**

1. 2 × 3 = ? **Đáp án:** 6.
2. 2 × 4 = ? **Đáp án:** 8.
3. 2 × 5 = ? **Đáp án:** 10.

**hard**

1. 2 × 8 = ? **Đáp án:** 16.
2. 2 × 9 = ? **Đáp án:** 18.
3. 2 × 7 = ? **Đáp án:** 14.

**very-hard**

1. 6 túi có 2 quả mỗi túi. Tổng số quả? **Đáp án:** 12.
2. 9 đôi tất, mỗi đôi 2 chiếc. Có mấy chiếc? **Đáp án:** 18.
3. 10 hộp, mỗi hộp 2 bút. Có bao nhiêu bút? **Đáp án:** 20.

### `math-g3-unitfrac3` – Một phần mấy

**medium**

1. Hình chia 3 phần bằng nhau, tô 1 phần. Phần tô là một phần mấy? **Đáp án:** 1/3.
2. Chia 4 phần đều, tô 1. **Đáp án:** 1/4.
3. Chia 2 phần đều, tô 1. **Đáp án:** 1/2.

**hard**

1. Một phần ba của 12 bút là mấy bút? **Đáp án:** 4.
2. Một phần tư của 20 nhãn là mấy nhãn? **Đáp án:** 5.
3. Một phần sáu của 18 quả là mấy quả? **Đáp án:** 3.

**very-hard**

1. Hình chia 4 phần không bằng nhau, tô 1 phần. Có chắc tô 1/4 không? **Đáp án:** không.
2. Tô 1/5 của 25 ô. Tô mấy ô? **Đáp án:** 5.
3. Hai hình đều chia 3 phần, chỉ hình A có các phần bằng nhau. Hình nào tô một phần đúng 1/3? **Đáp án:** A.

### `math-g3-word2step3` – Bài toán hai bước

**medium**

1. Có 4 túi, mỗi túi 5 viên bi. Tặng 3 viên. Còn bao nhiêu? **Đáp án:** 17.
2. Có 24 quả, chia 4 rổ đều, lấy 2 quả ở một rổ. Rổ đó còn mấy? **Đáp án:** 4.
3. Mai có 8 bút, Nam có gấp 3 lần Mai. Hai bạn có bao nhiêu? **Đáp án:** 32.

**hard**

1. Mỗi hộp có 9 bánh. Mua 7 hộp, bán 18 bánh. Còn bao nhiêu? **Đáp án:** 45.
2. 36 cây chia 6 hàng đều, trồng thêm 4 cây ở một hàng. Hàng đó có mấy? **Đáp án:** 10.
3. Bình có 18 tem, An có ít hơn Bình 7 tem. Tổng hai bạn? **Đáp án:** 29.

**very-hard**

1. Hai giá có 45 sách. Giá A có 18 sách. Chuyển 5 sách từ giá B ra bàn. B còn bao nhiêu? **Đáp án:** 22.
2. Có 6 hộp, mỗi hộp 8 bút. Tặng 16 bút. Còn bao nhiêu bút? **Đáp án:** 32.
3. Có 8 đội, mỗi đội 6 bạn. 12 bạn nghỉ. Còn bao nhiêu? **Đáp án:** 36.

### `math-g4-fracadd4` – Cộng phân số

**medium**

1. 1/7 + 2/7 = ? **Đáp án:** 3/7.
2. 2/9 + 4/9 = ? **Đáp án:** 2/3.
3. 1/5 + 3/5 = ? **Đáp án:** 4/5.

**hard**

1. 1/3 + 1/4 = ? **Đáp án:** 7/12.
2. 3/8 + 1/6 = ? **Đáp án:** 13/24.
3. 2/5 + 1/10 = ? **Đáp án:** 1/2.

**very-hard**

1. Sáng đi 2/7 km, chiều đi 3/14 km. Tổng quãng đường? **Đáp án:** 1/2 km.
2. Đã tô 1/6 tờ giấy màu xanh và 1/4 màu đỏ, không chồng lấn. Tô bao nhiêu phần? **Đáp án:** 5/12.
3. Một bình chứa 3/5 lít nước, rót thêm 1/4 lít. Có bao nhiêu? **Đáp án:** 17/20 lít.

### `math-g4-mass4` – Yến tạ tấn

**medium**

1. 2 yến = ? kg **Đáp án:** 20 kg.
2. 3 tạ = ? kg **Đáp án:** 300 kg.
3. 1 tấn = ? kg **Đáp án:** 1000 kg.

**hard**

1. 2 tạ 5 kg = ? kg **Đáp án:** 205 kg.
2. 1 tấn 3 tạ = ? kg **Đáp án:** 1300 kg.
3. 4 yến 8 kg = ? kg **Đáp án:** 48 kg.

**very-hard**

1. Bao A 2 tạ 10 kg, bao B 199 kg. Bao nào nặng hơn và hơn bao nhiêu? **Đáp án:** A, 11 kg.
2. Xe chở 1 tấn gạo, dỡ 3 tạ. Còn bao nhiêu kg? **Đáp án:** 700 kg.
3. 5 bao, mỗi bao 2 yến. Tổng bao nhiêu tạ? **Đáp án:** 1 tạ.

### `math-g5-decimaladd5` – Cộng số thập phân

**medium**

1. 3,2 + 1,5 = ? **Đáp án:** 4,7.
2. 6,4 + 2,3 = ? **Đáp án:** 8,7.
3. 1,25 + 2,50 = ? **Đáp án:** 3,75.

**hard**

1. 2,75 + 0,8 = ? **Đáp án:** 3,55.
2. 9,08 + 1,7 = ? **Đáp án:** 10,78.
3. 0,625 + 2,39 = ? **Đáp án:** 3,015.

**very-hard**

1. Hai đoạn dây dài 3,75 m và 0,8 m. Tổng dài bao nhiêu? **Đáp án:** 4,55 m.
2. Hai phần nước 1,275 lít và 0,65 lít. Tổng bao nhiêu? **Đáp án:** 1,925 lít.
3. Ba đoạn đường dài 1,25 km, 2,7 km, 0,85 km. Tổng? **Đáp án:** 4,8 km.

### `math-g5-percentof5` – Tìm giá trị phần trăm

**medium**

1. 10% của 200 là bao nhiêu? **Đáp án:** 20.
2. 25% của 80? **Đáp án:** 20.
3. 50% của 36? **Đáp án:** 18.

**hard**

1. 15% của 240? **Đáp án:** 36.
2. 12% của 350? **Đáp án:** 42.
3. 7,5% của 80? **Đáp án:** 6.

**very-hard**

1. Áo 240 000 đồng giảm 15%. Số tiền giảm? **Đáp án:** 36 000 đồng.
2. Vườn 360 m², 35% trồng rau. Diện tích rau? **Đáp án:** 126 m².
3. Bình 2,4 lít chứa 75% dung tích. Có bao nhiêu lít? **Đáp án:** 1,8 lít.

### `math-g5-trapezoid5` – Diện tích hình thang

**medium**

1. Hình thang hai đáy 6 cm và 10 cm, cao 4 cm. Diện tích? **Đáp án:** 32 cm².
2. Hai đáy 5 m, 9 m, cao 3 m. **Đáp án:** 21 m².
3. Hai đáy 8 cm, 12 cm, cao 5 cm. **Đáp án:** 50 cm².

**hard**

1. Đáy 4,5 m và 7,5 m, cao 2,4 m. **Đáp án:** 14,4 m².
2. Đáy 12 cm và 8 cm, cao 5 cm. **Đáp án:** 50 cm².
3. Đáy 6,2 m và 3,8 m, cao 1,5 m. **Đáp án:** 7,5 m².

**very-hard**

1. Diện tích 48 m², hai đáy 10 m và 6 m. Tìm chiều cao. **Đáp án:** 6 m.
2. Hai đáy 1,2 m và 80 cm, cao 0,5 m. Diện tích theo m²? **Đáp án:** 0,5 m².
3. Hai hình thang cùng cao 4 cm, tổng hai đáy lần lượt 12 cm và 16 cm. Hình nào rộng hơn, hơn bao nhiêu? **Đáp án:** hình thứ hai, 8 cm².

### `math-en-g1-num100` – Số đến 100

**medium**

1. Which number is twelve? **Đáp án:** 12.
2. Two tens and four ones make which number? **Đáp án:** 24.
3. Which number is fifty? **Đáp án:** 50.

**hard**

1. One ten and nine ones make which number? **Đáp án:** 19.
2. How many tens are in 70? **Đáp án:** 7.
3. Six tens and three ones make which number? **Đáp án:** 63.

**very-hard**

1. Which number has four tens and zero ones? **Đáp án:** 40.
2. Eight tens and five ones make which number? **Đáp án:** 85.
3. Choose one ten and six ones: 61, 16, 60, 10. **Đáp án:** 16.

### `math-en-g2-table2mul` – Bảng nhân 2

**medium**

1. 2 × 3 = ? **Đáp án:** 6.
2. 2 × 4 = ? **Đáp án:** 8.
3. 2 × 5 = ? **Đáp án:** 10.

**hard**

1. 2 × 8 = ? **Đáp án:** 16.
2. 2 × 9 = ? **Đáp án:** 18.
3. 2 × 7 = ? **Đáp án:** 14.

**very-hard**

1. Six bags, two apples in each. How many apples? **Đáp án:** 12.
2. Nine pairs of socks. How many socks? **Đáp án:** 18.
3. Ten boxes, two pens in each. How many pens? **Đáp án:** 20.

### `math-en-g3-unitfrac3` – Một phần mấy

**medium**

1. One of three equal parts is shaded. What fraction is shaded? **Đáp án:** 1/3.
2. One of four equal parts is shaded. **Đáp án:** 1/4.
3. One of two equal parts is shaded. **Đáp án:** 1/2.

**hard**

1. One third of 12 pens is how many? **Đáp án:** 4.
2. One fourth of 20 labels is how many? **Đáp án:** 5.
3. One sixth of 18 apples is how many? **Đáp án:** 3.

**very-hard**

1. Four unequal parts, one shaded. Is it necessarily one fourth? **Đáp án:** No.
2. Shade one fifth of 25 squares. How many? **Đáp án:** 5.
3. A has three equal parts, B has three unequal parts. Which can show one third with one part shaded? **Đáp án:** A.

### `math-en-g4-fracadd4` – Cộng phân số

**medium**

1. Add 1/7 and 2/7. **Đáp án:** 3/7.
2. Add 2/9 and 4/9. **Đáp án:** 2/3.
3. Add 1/5 and 3/5. **Đáp án:** 4/5.

**hard**

1. Add 1/3 and 1/4. **Đáp án:** 7/12.
2. Add 3/8 and 1/6. **Đáp án:** 13/24.
3. Add 2/5 and 1/10. **Đáp án:** 1/2.

**very-hard**

1. Walk 2/7 km in the morning and 3/14 km later. Total distance? **Đáp án:** 1/2 km.
2. Colour 1/6 of a sheet blue and 1/4 red, with no overlap. Total fraction coloured? **Đáp án:** 5/12.
3. Add 1/4 litre to 3/5 litre of water. Total? **Đáp án:** 17/20 litre.

### `math-en-g5-percentof5` – Tìm giá trị phần trăm

**medium**

1. Find 10% of 200. **Đáp án:** 20.
2. Find 25% of 80. **Đáp án:** 20.
3. Find 50% of 36. **Đáp án:** 18.

**hard**

1. Find 15% of 240. **Đáp án:** 36.
2. Find 12% of 350. **Đáp án:** 42.
3. Find 7.5% of 80. **Đáp án:** 6.

**very-hard**

1. A shirt costs 240,000 dong. A 15% discount. How much is the discount? **Đáp án:** 36,000 dong.
2. A garden is 360 m², with 35% for vegetables. Vegetable area? **Đáp án:** 126 m².
3. A 2.4-litre bottle is 75% full. How much water? **Đáp án:** 1.8 litres.

### `en-g1-u01` – Sân trường

**medium**

1. [Audio: ball] Chọn hình đúng. **Đáp án:** bóng.
2. [Audio: bike] Chọn hình đúng. **Đáp án:** xe đạp.
3. [Audio: book] Chọn hình đúng. **Đáp án:** sách.

**hard**

1. [Audio: bike] Chọn hình trong bóng, xe đạp, sách, bàn. **Đáp án:** xe đạp.
2. [Audio: book] Chọn hình trong vở, sách, bóng, xe đạp. **Đáp án:** sách.
3. [Audio: ball] Chọn hình trong bóng, hộp, xe đạp, sách. **Đáp án:** bóng.

**very-hard**

1. [Tranh sân trường: bé đá một quả bóng] Chọn từ cho vật bé đá. **Đáp án:** ball.
2. [Tranh: bé đội mũ bảo hiểm và dắt xe hai bánh có bàn đạp] Chọn từ cho xe. **Đáp án:** bike.
3. [Tranh: bé ngồi, mở vật có nhiều trang] Chọn từ cho vật. **Đáp án:** book.

### `en-g2-u01` – Sinh nhật

**medium**

1. [Audio: pizza] Chọn hình. **Đáp án:** pizza.
2. [Audio: pasta] Chọn hình. **Đáp án:** pasta.
3. [Audio: popcorn] Chọn hình. **Đáp án:** popcorn.

**hard**

1. Chọn hình của từ nghe được [audio: popcorn] trong bốn hình món ăn. **Đáp án:** bỏng ngô.
2. [Audio: pasta] Chọn món mì. **Đáp án:** pasta.
3. [Audio: pizza] Chọn món bánh tròn có lớp phủ. **Đáp án:** pizza.

**very-hard**

1. [Tranh: bé ăn món ngô nổ từ túi] Chọn từ đúng. **Đáp án:** popcorn.
2. [Tranh: đĩa mì sợi, bé dùng nĩa] Chọn từ đúng. **Đáp án:** pasta.
3. [Tranh: bánh tròn được chia thành miếng tam giác] Chọn từ đúng. **Đáp án:** pizza.

### `en-g3-u05` – Sở thích

**medium**

1. What is your hobby? I like ___. (picture: singing) **Đáp án:** singing.
2. Which word means vẽ? **Đáp án:** drawing.
3. My hobby is ___. (picture: dancing) **Đáp án:** dancing.

**hard**

1. A: What's your hobby? B: ___ (picture: a girl drawing) **Đáp án:** I like drawing..
2. Choose: I like (dance/dancing) [picture]. **Đáp án:** dancing.
3. A: What's your hobby? B: My hobby ___ singing. **Đáp án:** is.

**very-hard**

1. Linh likes singing. Nam likes drawing. Who likes drawing? **Đáp án:** Nam.
2. Mai says, 'I like dancing.' Which picture matches her hobby? **Đáp án:** girl dancing.
3. An likes drawing, not singing. Choose his reply to 'What's your hobby?' **Đáp án:** I like drawing..

### `en-g4-u01` – Bạn bè và quốc gia

**medium**

1. Which country is 'Viet Nam'? (map/name choice) **Đáp án:** Viet Nam.
2. Where are you from? I'm from ___. (flag of Japan) **Đáp án:** Japan.
3. Choose the country name for the Australian flag. **Đáp án:** Australia.

**hard**

1. A: Where are you from? B: I'm ___ Viet Nam. **Đáp án:** from.
2. A: Where's Tom from? B: ___ from America. **Đáp án:** He's.
3. Mia is from England. Choose the sentence about Mia. **Đáp án:** She's from England..

**very-hard**

1. Tom is from Australia. May is from Japan. Who is from Japan? **Đáp án:** May.
2. Hoa is from Viet Nam and Ben is from America. Which answer is correct for 'Where's Ben from?' **Đáp án:** He's from America..
3. A: I'm from England. B: I'm from Japan. Which person is from England? **Đáp án:** A.

### `en-g5-u05` – Nghề tương lai

**medium**

1. Which job helps put out fires? **Đáp án:** firefighter.
2. Which job grows and cares for plants? **Đáp án:** gardener.
3. Which job reports news? **Đáp án:** reporter.

**hard**

1. What would you like to be? I'd like ___ a reporter. **Đáp án:** to be.
2. Why would you like to be a gardener? Because I'd like to ___. **Đáp án:** grow plants.
3. She'd like to help put out fires. What would she like to be? **Đáp án:** a firefighter.

**very-hard**

1. Mai likes writing news and talking to people. Nam loves growing flowers. What would Mai like to be? **Đáp án:** a reporter.
2. Ben wants to help during fires. Choose his answer to 'Why would you like to be a firefighter?' **Đáp án:** Because I'd like to help people..
3. Hoa wants to care for trees and plants, not report news. Which reply fits her? **Đáp án:** I'd like to be a gardener..

### `vi-g1-reading-theme01` – Đọc hiểu – Tôi và các bạn

**medium**

1. Đọc: 'Lan có bút. Lan cho Mai mượn.' Ai có bút? **Đáp án:** Lan.
2. 'Nam đá bóng.' Nam làm gì? **Đáp án:** đá bóng.
3. 'Hoa chào bạn.' Hoa chào ai? **Đáp án:** bạn.

**hard**

1. Đọc: 'Bé An đến lớp. An gặp Bình. Hai bạn cùng đọc.' Hai bạn làm gì? **Đáp án:** cùng đọc.
2. 'Mai có hai bút. Bạn quên bút. Mai cho bạn mượn một bút.' Mai cho bạn mượn gì? **Đáp án:** bút.
3. 'Lan ngã. Nam đỡ Lan dậy.' Ai đỡ Lan? **Đáp án:** Nam.

**very-hard**

1. Đọc: 'Hà quên thước. Minh có hai thước. Minh đưa Hà một thước.' Minh đã làm gì để giúp Hà? **Đáp án:** cho mượn thước.
2. 'Bé Bin muốn chơi bóng. Sân ướt. Hai bạn vào lớp đọc sách.' Vì sao không chơi bóng ở sân? **Đáp án:** sân ướt.
3. 'An đến lớp sớm. Bình chưa đến. An để dành một chỗ bên mình.' An để dành chỗ cho ai? **Đáp án:** Bình.

### `vi-g2-word-objects` – Từ chỉ sự vật, hoạt động, đặc điểm

**medium**

1. Từ nào chỉ sự vật: bàn, chạy, đẹp, nhanh? **Đáp án:** bàn.
2. Từ nào chỉ hoạt động: cây, hát, xanh, sách? **Đáp án:** hát.
3. Từ nào chỉ đặc điểm: mèo, đọc, tròn, bút? **Đáp án:** tròn.

**hard**

1. Trong 'Bé Nam đọc sách', từ chỉ hoạt động là gì? **Đáp án:** đọc.
2. Trong 'Bông hoa đỏ', từ chỉ đặc điểm là gì? **Đáp án:** đỏ.
3. Trong 'Con mèo chạy', từ chỉ sự vật là gì? **Đáp án:** con mèo.

**very-hard**

1. Chọn cặp cùng chỉ hoạt động: đọc–viết, bàn–ghế, đỏ–xanh, sách–đẹp. **Đáp án:** đọc–viết.
2. Chọn câu có cả từ chỉ hoạt động và đặc điểm: 'Bé vẽ bông hoa đỏ.' **Đáp án:** vẽ, đỏ.
3. Trong 'Chú chó nhỏ chạy nhanh', chọn từ chỉ sự vật và từ chỉ hoạt động. **Đáp án:** chú chó, chạy.

### `vi-g3-punctuation` – Dấu câu và câu hỏi

**medium**

1. Điền dấu: 'Bạn tên là gì__' **Đáp án:** ?.
2. 'Em đi học__' **Đáp án:** ..
3. 'Ôi, đẹp quá__' **Đáp án:** !.

**hard**

1. Chọn dấu để ngăn cách: 'Em mua bút__ vở và thước.' **Đáp án:** ,.
2. 'Mẹ hỏi: Con đã làm bài chưa__' **Đáp án:** ?.
3. 'Chúc mừng bạn__' (lời reo vui) **Đáp án:** !.

**very-hard**

1. Chọn cặp dấu: 'Bạn đi đâu__ Mình đến thư viện__' **Đáp án:** ?, ..
2. Sửa dấu sai: 'Hôm nay trời đẹp?' (câu kể). **Đáp án:** ..
3. 'Ôi__ bông hoa đẹp quá__' (lời reo, ngắt sau Ôi). **Đáp án:** ,, !.

### `vi-g4-language-w01` – Danh từ

**medium**

1. Danh từ trong 'Mây bay' là gì? **Đáp án:** mây.
2. Từ nào là danh từ: chạy, xanh, học sinh, nhanh? **Đáp án:** học sinh.
3. Từ nào gọi tên một vật: bút, hát, cao, đẹp? **Đáp án:** bút.

**hard**

1. Trong 'Chị Lan đọc truyện', chọn danh từ chỉ người. **Đáp án:** chị Lan.
2. Trong 'Cơn mưa làm ướt đường', chọn danh từ chỉ hiện tượng tự nhiên. **Đáp án:** cơn mưa.
3. Chọn nhóm toàn danh từ: cây–hoa–lá / chạy–đi–hát / xanh–đỏ–vàng / nhanh–đẹp–vui. **Đáp án:** cây–hoa–lá.

**very-hard**

1. Trong 'Niềm vui hiện rõ trên khuôn mặt', chọn danh từ chỉ khái niệm. **Đáp án:** niềm vui.
2. Trong 'Mẹ nấu cơm. Bé dọn bàn.', chọn nhóm danh từ chỉ đồ vật và món ăn. **Đáp án:** cơm, bàn.
3. Trong 'Cơn gió thổi làm lá rung', chọn danh từ chỉ hiện tượng và sự vật. **Đáp án:** cơn gió, lá.

### `vi-g5-language-w05` – Từ đồng nghĩa

**medium**

1. Từ gần nghĩa với chăm chỉ là gì: siêng năng, lười, vội, yếu? **Đáp án:** siêng năng.
2. Từ gần nghĩa với dũng cảm? **Đáp án:** can đảm.
3. Từ gần nghĩa với vui vẻ? **Đáp án:** vui tươi.

**hard**

1. Thay 'chăm chỉ' trong 'Lan chăm chỉ học tập' bằng từ gần nghĩa. **Đáp án:** siêng năng.
2. Chọn từ gần nghĩa với 'rộng lớn' khi tả biển: bao la, bé nhỏ, ngắn, hẹp. **Đáp án:** bao la.
3. Chọn từ gần nghĩa với 'yên tĩnh' khi tả thư viện: tĩnh lặng, ồn ào, vội vã, nhộn nhịp. **Đáp án:** tĩnh lặng.

**very-hard**

1. Chọn từ phù hợp lời kính trọng: 'Vị anh hùng đã ___ vì đất nước.' (hi sinh, mất hút, biến mất, vắng mặt). **Đáp án:** hi sinh.
2. Chọn câu giữ nghĩa gần nhất với 'Bà kể chuyện bằng giọng dịu dàng': Bà kể chuyện bằng giọng êm ái / giọng gay gắt / giọng ồn ào / giọng giận dữ. **Đáp án:** giọng êm ái.
3. Hai từ 'nhỏ' và 'bé' gần nghĩa khi tả kích thước. Trong 'em bé', thay bằng 'em nhỏ' có luôn giữ sắc thái như nhau không? **Đáp án:** không, cần chọn từ theo ngữ cảnh.

## 6. Cổng duyệt trước giai đoạn B

- [ ] Xác nhận đúng sách in 2026 và mục lục từng lớp; chỉnh các `needsReview`.
- [ ] Xác nhận tuần/học kì, bài đọc, từng thành phần tiếng Việt và Lesson/Review tiếng Anh.
- [ ] Xác nhận phạm vi số, phép tính, dạng bài và từng cấp độ.
- [ ] Hoàn thiện, duyệt đủ 3 câu mẫu × 3 cấp độ cho tất cả chủ đề được chọn.
- [ ] Xác nhận các tài nguyên hình/nghe có thể hỗ trợ trong app, không lộ đáp án.
- [ ] Chỉ bắt đầu giai đoạn B sau khi chủ dự án trả lời “duyệt”.

Chưa đổi source runtime, README, version ngân hàng, D1, chưa chạy build. Không commit/push.
