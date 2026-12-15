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

## Mốc 3.280 câu · 121b487d4873dfc7c6a189f4cd9c09c46f65972a

PR #59–#64 đã hợp nhất vào `studytv-poc-native`. APK debug chứa 60 tệp trùng khớp với nguồn: **3.280/30.000 câu**, còn thiếu 26.720 trước khi xử lý trùng. Lớp 1 có 730 câu (medium 300, hard 220, very-hard 210); lớp 2–5 giữ nguyên lần lượt 600, 750, 600, 600.

- Kiểm tra tăng dần đạt, không phát sinh lỗi mới ngoài 761 mục đã ghi nhận (750 thiếu học kỳ và 11 đề trùng). Còn 1.250 cặp gần trùng do thuật toán gợi ý, cần người rà soát. Chưa đạt tiêu chí cuối cùng.
- Kiểm tra cục bộ: Node 32/32, JVM 6/6, Gradle 8.7 tạo APK debug thành công. SHA-256: `50814ce2cb4cf455f7fe8691bb64c94a8d0bb179d542a7fda82bd574383097a5`. Không phát hành hoặc cập nhật TV.
- Kiểm tra riêng trên **bản thử 3.270 câu** bằng Robolectric API 30, cấu hình TV không cảm ứng 1920 × 1080: mở/đóng màn câu hỏi, bốn phím hướng và OK, bộ đếm đúng/sai, chữ dài, đa giác, lịch sử và lời nhắc khi TTS báo lỗi. Đây là mô phỏng cục bộ, không xác nhận âm thanh, điều khiển, tạm dừng/phát tiếp YouTube hoặc hiển thị trên TV thật.

## Mốc 3.380 câu · bc38cf69c07b6d00bc6dd4cf60a72e897d5a2672

Sau PR #65 và #66 trên `studytv-poc-native`, 60 tệp trong APK debug khớp với nguồn tại mốc này: **3.380/30.000 câu**, còn thiếu 26.620 trước khi xử lý trùng. Lớp 1 có 830 câu (medium 400, hard 220, very-hard 210); lớp 2–5 không đổi so với mốc 3.280.

- Kiểm tra tăng dần: không có lỗi mới. Còn 711 mục đã ghi nhận (700 thiếu học kỳ và 11 đề trùng) và 1.204 cặp gần trùng cần rà soát. **Chưa đạt điều kiện phát hành.**
- Kiểm tra cục bộ: Node 32/32, JVM 6/6, Gradle 8.7 tạo APK debug thành công. SHA-256: `ccb5f9076507444a6d948506ab771bee449d62972da798c2cc204b61d38e267c`. Chưa thử trên TV thật, chưa phát hành. Kết quả mô phỏng 3.270 không thay thế kiểm thử của mốc này.

## Mốc 4.022 câu · 8f4d705fbda7d5d9378b30955182eb5cc186917d

Tại thời điểm hợp nhất PR #88 (15/12/2026, 09:19:26 giờ Việt Nam), sau đợt PR #69–#88, nhánh `studytv-poc-native` có **4.022/30.000 câu**. Đây là số đếm tại commit trên, chưa trừ các đề cần xử lý trùng. Chưa tệp nào trong 60 tệp đủ 500 câu.

| Lớp | medium | hard | very-hard | Tổng | Còn thiếu |
|---|---:|---:|---:|---:|---:|
| 1 | 400 | 308 | 304 | 1.012 | 4.988 |
| 2 | 336 | 340 | 310 | 986 | 5.014 |
| 3 | 324 | 250 | 250 | 824 | 5.176 |
| 4 | 200 | 200 | 200 | 600 | 5.400 |
| 5 | 200 | 200 | 200 | 600 | 5.400 |
| **Tổng** | **1.460** | **1.298** | **1.264** | **4.022** | **25.978** |

- Kiểm tra tăng dần: không có lỗi mới. Còn 456 mục cũ: 450 câu Tiếng Việt thiếu học kỳ và 6 cặp đề Tiếng Anh trùng chính xác giữa lớp 4 và lớp 5 ở mức medium. 782 cặp có nội dung gần nhau do công cụ gợi ý cần đọc lại, chưa thể kết luận là trùng.
- Kiểm thử cục bộ: Node 34/34, JVM 6/6. Gradle 8.7 tạo APK debug thành công; 60 tệp JSON đóng gói khớp từng byte với nguồn. SHA-256 của APK debug: `59688eea32c0af3249bc3011ce8d7f4150fd04ecc86f247d82dc2eae70f66ce0`.
- Giao diện câu hỏi Android TV được duyệt qua bản xem trước trên trình giả lập (PR #83). Việc triển khai giao diện Gateway (PR #75) là đợt riêng, không tự cập nhật ứng dụng trên TV. Mốc này chưa được kiểm thử trên TV thật hoặc phát hành dưới dạng APK release. **Chưa đạt điều kiện phát hành ngân hàng câu hỏi.**

## Mốc 6.326 câu · eeed646f56c3747ede72deebd31da273a1569886

Tại [PR #135](https://github.com/duongtuanvu/mcp/pull/135) (15/12/2026, 10:33:19 giờ Việt Nam), nhánh `studytv-poc-native` có **6.326/30.000 câu** trong 60 tệp. Đây là mốc lịch sử, không phải số liệu trực tiếp của nhánh hay của TV.

| Lớp | medium | hard | very-hard | Tổng | Còn thiếu |
|---|---:|---:|---:|---:|---:|
| 1 | 800 | 748 | 356 | 1.904 | 4.096 |
| 2 | 536 | 340 | 340 | 1.216 | 4.784 |
| 3 | 400 | 384 | 368 | 1.152 | 4.848 |
| 4 | 360 | 340 | 340 | 1.040 | 4.960 |
| 5 | 364 | 340 | 310 | 1.014 | 4.986 |
| **Tổng** | **2.460** | **2.152** | **1.714** | **6.326** | **23.674** |

- Kiểm tra cục bộ: Gateway 34/34 bài đạt. Chế độ tăng dần ghi nhận 0 lỗi và 0 mục cũ được hoãn.
- Kiểm tra nghiêm ngặt **chưa đạt**: 58 lỗi, đều do mỗi tệp chưa đủ 500 câu (`bank.size`). Chỉ hai tệp Tiếng Anh lớp 1, `1_1_medium.json` và `1_1_hard.json`, đủ 500 câu mỗi tệp. Cần rà soát 45 cặp gần trùng; đây là gợi ý của công cụ, không phải lỗi đã xác nhận. Kiểm tra tự động không thay thế thẩm định nội dung.
- Bản APK Full Test đã gửi riêng là [PR #123](https://github.com/duongtuanvu/mcp/pull/123) (`a8a3dc54`, **5.520 câu**), không phải bản 6.326 câu. Giao diện đăng ký Gateway ở PR #132 là thay đổi web riêng, không nằm trong APK. Mốc #135 chưa được kiểm thử trên TV thật và chưa đủ điều kiện phát hành.

## Mốc 10.088 câu · 1022c4367a6373112f09c3da3c894ea8092f94be

Khi [PR #181](https://github.com/duongtuanvu/mcp/pull/181) được hợp nhất vào `studytv-poc-native` (15/12/2026, 11:54:51 giờ Việt Nam), 60 tệp nguồn có **10.088/30.000 câu**. Số liệu dưới đây chỉ áp dụng cho mốc này.

| Lớp | medium | hard | very-hard | Tổng | Còn thiếu |
|---|---:|---:|---:|---:|---:|
| 1 | 800 | 748 | 744 | 2.292 | 3.708 |
| 2 | 756 | 740 | 740 | 2.236 | 3.764 |
| 3 | 1.644 | 1.344 | 488 | 3.476 | 2.524 |
| 4 | 360 | 340 | 340 | 1.040 | 4.960 |
| 5 | 364 | 340 | 340 | 1.044 | 4.956 |
| **Tổng** | **3.924** | **3.512** | **2.652** | **10.088** | **19.912** |

- Kiểm tra cục bộ: Gateway đạt 34/34. Kiểm tra tăng dần: 0 lỗi, 0 mục hoãn.
- Kiểm tra nghiêm ngặt **chưa đạt**: 9 tệp đủ 500 câu, 51 tệp còn thiếu (`bank.size`), không có lỗi khác. Công cụ không gợi ý cặp gần trùng nào; kết quả này không thay thế việc giáo viên thẩm định nội dung.
- APK Full Test v22 đã gửi riêng vẫn có **5.520 câu** từ mốc `a8a3dc54`. Chưa kiểm thử mốc 10.088 câu trên TV thật, chưa phát hành.
