# Giai đoạn B — ba môn ưu tiên, bản ứng viên generator

**Chưa phải bản production.** Chỉ tạo dữ liệu và tài liệu xem trước. Chưa thay `public/banks`, `scripts/build-banks.mjs`, BANK_VERSION trong app, runtime hoặc DB; chưa commit/push.

## Kết quả

- Curriculum `gdpt2018-kntt-2026`, 572/572 chủ đề có handler ở ba môn: Toán 240, tiếng Anh 92, Toán tiếng Anh 240. 14/187 chủ đề tiếng Việt là thử nghiệm cũ, chưa phát hành; giữ bank tiếng Việt v3 khi tích hợp. Tổng 586/759 chủ đề có handler, 20 chủ đề tiếng Việt chưa gắn bài.
- 45 bank ứng viên, 1.716 tổ hợp chủ đề/cấp độ, 32 câu/tổ hợp, tổng 54.912 câu/seed. A/B/C/D mỗi vị trí 13.728 lần. 2.880 câu có sơ đồ cấu trúc (`visual.format=diagram-v1`).
- Kiểm thử 4 seed: `gdpt2018-kntt-2026`, `qa-priority-1`, `qa-priority-2`, `qa-priority-3`. Không trùng khóa nội dung trong từng bank (text chuẩn hóa + dữ liệu sơ đồ). 52.701 văn bản câu hỏi phân biệt tính theo tổng từng bank; không xem cùng lời hỏi nhưng hình khác là trùng nội dung. Đây không phải phép đo tương đồng ngữ nghĩa hoặc tương đương hình học.
- Tiếng Anh lớp 1/5 trùng văn bản 0 câu ở cả 3 cấp độ (seed mặc định).
- `node --test tests/curriculum-draft.test.mjs`: 9/9 test PASS. Xem `test-output.txt`. Test kiểm tra cấu trúc, tính tái lập, phân bố đáp án, đáp án từ dữ liệu audit, phạm vi Toán lớp 1, hình học và một số quy tắc độ khó. Sáu nhãn nhiệm vụ là chỉ số cấu trúc, không thay thế kiểm định sư phạm; không phải mọi mức độ đã được giáo viên duyệt. Kiểm tra đáp án ngôn ngữ dựa trên dữ liệu ngữ liệu, không đảm bảo mọi cách diễn đạt/distractor đều tự nhiên.

## Chạy thử (Node.js)

```sh
node --test tests/curriculum-draft.test.mjs
node scripts/curriculum-preview.mjs docs/curriculum-coverage.csv
node scripts/priority-preview.mjs
```

`generatePriorityPreviewBank(grade, level, subject, {seed})` chỉ sinh bank ứng viên cho môn 0, 1, 2, không ghi file production. `generateGradeBank` vẫn bị khóa do chưa đủ Tiếng Việt. Không thay thế `build-banks.mjs` bằng preview script.

## Tài liệu

- `priority-topic-statistics.csv`: từng chủ đề/cấp độ, số câu, nội dung/text riêng biệt, vị trí đáp án và số sơ đồ.
- `priority-bank-statistics.csv`: 45 bank ưu tiên.
- `priority-qa-summary.json`: thống kê tổng và độ trùng lớp 1/5 tiếng Anh.
- `priority-samples.json`: 3 câu mẫu mỗi tổ hợp chủ đề/cấp độ.
- `priority-diagram-review.html`: 90 câu có sơ đồ để mở trực tiếp trong trình duyệt, xem đáp án bằng nút mở rộng.
- `curriculum-coverage.csv`: độ phủ độc lập theo từng chủ đề, gồm bản thử nghiệm tiếng Việt. Không phải thống kê bank cuối.

## Chốt chặn trước tích hợp/phát hành

1. Đối chiếu `needsReview` với sách thật, nhất là phạm vi unit tiếng Anh, dạng bài nhận biết/ghép hình, chất lượng bẫy và độ khó thật của từng chủ đề. Tiếng Anh lớp 1–2 hiện có ngữ liệu chữ/emoji, chưa có nghe thuần túy và bộ tranh minh họa hoàn chỉnh.
2. App đang có Question interface chỉ chứa text/options/context; cần hỗ trợ `visual` nhất quán tại Arena, assessment, practice HTML/PDF, dữ liệu đề giao lớp học, bảo toàn câu cũ. Không đưa SVG thô từ người dùng vào DOM. Dùng DSL đã giới hạn primitives hoặc render thành ảnh cục bộ. Kiểm tra hình rõ trên màn hình nhỏ và bản in. Kiểm tra TTS trên thiết bị thật.
3. Mixed version: `BANK_VERSION=4` cho 0/1/2, `bankVersionForSubject(3)=3`; giữ `studytv-generator.snapshot.mjs` cho môn 3. Chỉnh validateBank, bank URL/cache, chooseQuestions dedup theo nội dung gồm visual, tất cả nơi dùng BANK_VERSION, assessment/plan, practice, classroom. Không xóa dữ liệu lớp học đã lưu. Chuyển reviewQueue/recentIds theo version từng môn, giữ xu/xp và dữ liệu môn 3, xử lý sync thiết bị cũ. Đánh giá lại giới hạn learningStats 80 và nhóm chủ đề cho bài đánh giá 20 câu.
4. Xây dựng bank 45+15 theo version môn, cập nhật README và test toàn dự án, kiểm tra statics và build, kiểm thử UI trên thiết bị thật. Chỉ push nhánh production khi đạt tiêu chí. Chưa chạy npm test/npm run build toàn repo vì code mới chưa được tích hợp vào checkout Windows. Không migration D1 trong bản này.
