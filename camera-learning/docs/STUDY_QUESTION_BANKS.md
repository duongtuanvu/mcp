# Nguồn câu hỏi cho ba tính năng học

Admin → **Nguồn câu hỏi** quản lý một công tắc dùng chung cho **Kho bài tập**, **Tạo đề luyện tập** và **Đánh giá năng lực**. Công tắc mặc định tắt: các trang giữ cách dùng ngân hàng sinh từ chương trình hiện tại. Game camera và các chế độ khác không đổi.

## Cài đặt và vận hành

- Migration D1 `0009_study_question_banks.sql` tạo hai bảng mới, không chỉnh bảng cũ. Môi trường local: `npm run db:local`, sau đó chạy Worker thông qua Wrangler để kiểm thử đầy đủ. Vite chạy độc lập chỉ phục vụ bộ tự sinh.
- Chọn lớp, môn, độ khó trong Admin rồi tải file JSON tương ứng lên. File không hợp lệ không thay thế bộ hiện tại; chọn lại cùng tổ hợp để cập nhật bộ đó. Tối đa 512.000 byte mỗi file.
- Chỉ bật công tắc sau khi đã nạp dữ liệu phù hợp. Admin hiển thị số tổ hợp đã nạp trên 60. Khi bật, tổ hợp thiếu file báo chưa có bộ câu hỏi, không trộn câu tự sinh. Tắt công tắc để quay về bộ tự sinh; file đã nạp vẫn được giữ.
- File chỉ chứa nội dung bài tập được phép hiển thị công khai; không đưa dữ liệu học sinh, thông tin cá nhân hoặc bí mật vào JSON. Quyền thay đổi vẫn theo Cloudflare Access của Admin.
- Không có tệp nào nạp tự động khi cài tính năng. File [3_0_medium.example.json](3_0_medium.example.json) là bộ mẫu 20 câu Toán lớp 3 có thể dùng thử ở local; không đưa bộ mẫu vào production mặc định. Các trang học cần kết nối mạng để đọc cấu hình mới nhất của Admin.

## Định dạng schemaVersion 1

Mỗi file tương ứng một khóa `lớp_môn_level`, ví dụ `3_0_medium`. Tên tệp có thể là `3_0_medium.json`; hệ thống xác nhận bằng nội dung và lựa chọn ở Admin, không dựa vào tên file.

- `grade`: số nguyên 1–5.
- `subject`: 0 Toán, 1 Tiếng Anh, 2 Toán tiếng Anh, 3 Tiếng Việt.
- `level`: `medium` (Vừa sức), `hard` (Nâng cao), `very-hard` (Thử thách).
- `questions`: 20–1.500 câu văn bản. Ít nhất 5 chủ đề có từ 4 câu khác nhau để bài đánh giá phục vụ cấu trúc 20 câu hiện tại.
- Mỗi câu có `id` nguyên không âm và không trùng, `topic` (mã chữ/số hoặc gạch ngang/gạch dưới), `text`, đúng bốn `options` khác nhau, `correct` từ 0–3, `explanation`. `context` tùy chọn. Hình minh họa và kịch bản nghe tùy chỉnh chưa hỗ trợ trong schema này. Người soạn cần kiểm tra lại cách diễn đạt, đơn vị và đáp án.
- Ví dụ rút gọn để minh họa schema (không đủ số câu để tải lên):

```json
{
  "schemaVersion": 1,
  "grade": 3,
  "subject": 0,
  "level": "medium",
  "questions": [{
    "id": 1,
    "topic": "phep-cong",
    "text": "An có 5 quả cam. Mẹ cho An thêm 2 quả cam. An có tất cả bao nhiêu quả cam?",
    "options": ["6 quả cam", "7 quả cam", "8 quả cam", "9 quả cam"],
    "correct": 1,
    "explanation": "An có tất cả 7 quả cam vì 5 cộng 2 bằng 7."
  }]
}
```

## Kiểm thử tích hợp local

Sau khi build, chạy `npx wrangler deploy --dry-run --outdir .wrangler/study-dry`, rồi chạy
`node tests/study-question-worker.integration.mjs .wrangler/study-dry/index.js`.
Smoke test chạy Worker trên Miniflare với D1 tạm và Cloudflare Access giả lập;
không ghi DB production và không gửi request sang Cloudflare.
