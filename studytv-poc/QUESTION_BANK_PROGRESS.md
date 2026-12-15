# StudyTV Native · Tiến độ ngân hàng tĩnh

**Đang biên soạn, chưa đạt điều kiện phát hành.** Nhánh đích: `studytv-poc-native`. Các số dưới đây gắn với từng bản kiểm tra, không phải số câu cài trên TV của người dùng.

## Mốc ban đầu: 1a96efbc6f9d3bfa0b6c1924906ae94766548368

Kiểm tra tài sản của mốc này bằng bộ kiểm tra mới, không thay nội dung. 60 tệp JSON, 3.150/30.000 câu; thiếu 26.850 câu trước khi xử lý trùng. Chưa có tệp nào đủ 500.

| Lớp | medium | hard | very-hard | Tổng | Còn thiếu |
|---|---:|---:|---:|---:|---:|
| 1 | 200 | 200 | 200 | 600 | 5.400 |
| 2 | 200 | 200 | 200 | 600 | 5.400 |
| 3 | 250 | 250 | 250 | 750 | 5.250 |
| 4 | 200 | 200 | 200 | 600 | 5.400 |
| 5 | 200 | 200 | 200 | 600 | 5.400 |

- Kiểm tra nghiêm ngặt: **không đạt**, 826 mục (60 tệp thiếu câu, 750 câu Tiếng Việt thiếu `semester`, 16 đề Tiếng Anh lặp giữa các lớp cùng trình độ). Không có ID trùng hoặc đề trùng chính xác giữa các trình độ theo khóa dưới đây.
- 1.308 ứng viên gần trùng cần xem lại, không phải 1.308 lỗi chắc chắn. 97 câu có hình, 1.500 có `speech`, trong đó 300 bài nghe chọn hình. Bộ kiểm tra cũ không nhận dạng đa giác; kiểm tra mới yêu cầu hình có diện tích và các đỉnh trong khung. Cần bản Android hỗ trợ vẽ đa giác.
- Toán và Toán tiếng Anh: tự tính được 649/1.650 đáp án từ đề, còn 1.001 câu cần đối chiếu thủ công. Kiểm tra riêng 865 đẳng thức trong lời giải, không phát hiện sai số trong phần đã tính. Không cộng hai con số này làm độ phủ.
- Node 24.24.0 trên Linux: 29/29 test Gateway với bộ kiểm tra mới trên mốc ban đầu. Đây **không** phải kết quả CI, kiểm thử TV hay thẩm định của giáo viên.

## Cách kiểm tra từ thư mục gốc

```sh
# Sau khi biên soạn: làm mới chỉ mục số lượng, không tạo câu hỏi.
npm --prefix studytv-gateway run banks:sync
node studytv-poc/scripts/verify-banks.mjs --incremental
(cd studytv-gateway && node --test)

# Kiểm tra tiêu chí cuối cùng (mặc định); trả mã 1 nếu chưa đạt.
node studytv-poc/scripts/verify-banks.mjs --json > bank-report.json
```

- Báo cáo JSON có `grades`, `banks` (số lượng, chủ đề, học kỳ, mức độ làm bài, A/B/C/D và phương tiện theo tệp), `errors`, `debt`, `near`, `math.manual`. Mỗi phát hiện nêu tệp, vị trí từ 0 và ID khi có. Không chép báo cáo vào assets.
- `--incremental` kiểm tra đủ 60 tệp đúng tên, metadata, dung lượng tối đa 2 MiB/tệp và số lượng từ mốc ban đầu đến 500. Chỉ 766 lỗi gốc có dấu vân tay trong `scripts/bank-debt.json` được hoãn: SHA-256 rút gọn của loại lỗi, tệp và dữ liệu câu hỏi sắp theo khóa, gồm cả câu đối chiếu nếu trùng. Sửa câu mà giữ lỗi hoặc thêm lỗi mới sẽ không được miễn. Không cập nhật danh sách miễn trừ khi thêm câu. Chế độ mặc định không miễn lỗi nào và bắt buộc đúng 500 câu mỗi tệp.
- Mỗi tệp cần nhiều hơn một chủ đề. Từng vị trí đáp án lệch tối đa 5 câu so với 125 khi đủ bộ; trong lúc biên soạn cho phép sai khác tối đa 5% số câu mỗi tệp hoặc 2 câu nếu lớn hơn. Phân bố không chứng minh đúng chương trình hay độ khó.
- Trùng chính xác xét nội dung đã chuẩn hóa Unicode, chữ thường, khoảng trắng và một số dấu câu, ngữ cảnh, lời nghe thực tế, hình vẽ. Đổi thứ tự đáp án hay thay phương án nhiễu không tạo câu mới. Gần trùng so mẫu đã ẩn số và độ tương đồng cặp từ (Dice ≥ 0,74; tối đa 5 nhóm ứng viên, mỗi nhóm 24 câu); đây là gợi ý rà soát, không bắt được mọi biến thể.
- Kiểm tra toán chỉ giải biểu thức xác định, một số dạng lời văn nhận dạng trọn đề và đếm góc đơn giản. Kiểm tra cấu trúc lời giải và các đẳng thức đọc được không chứng minh lập luận đúng. Cần đọc lại ngôn ngữ, dữ kiện, đơn vị, đáp án, lời giải, tính phù hợp với lớp, độ khó và ứng viên trùng trước phát hành. Phải thử hình, TTS và phương án thay thế khi không có giọng đọc trên TV thật.

Mỗi đợt tích hợp ghi thêm mốc, số lượng, lỗi tồn và kết quả đã chạy; không thay mốc gốc bằng dự báo.
