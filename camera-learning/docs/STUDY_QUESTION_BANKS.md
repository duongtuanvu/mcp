# Ngân hàng câu hỏi tĩnh
Admin → Nguồn câu hỏi chỉ lưu trạng thái trong D1 (migration 0009). Không upload JSON và không đọc/ghi study_question_files. Bảng cũ được giữ để bảo toàn dữ liệu.
Mỗi file tại public/question-banks/Lớp_Môn_TrìnhĐộ.json. Lớp 1–5; môn 0 Toán, 1 Anh, 2 Toán Anh, 3 Tiếng Việt; level medium, hard, very-hard.
60 file JSON gồm 57.924 câu. 45 bộ Toán/Anh/Toán Anh (54.912 câu) sinh từ generator chương trình hiện có với seed study-static-v1, 32 câu/chủ đề theo curriculum hiện tại; 15 bộ Tiếng Việt (3.012 câu) là bộ khởi đầu theo lớp, chưa phủ đủ tất cả nội dung lớp 2–5. Không đánh dấu needsReview=false và không khẳng định đã thẩm định giáo viên.
npm run study:build kiểm tra file, tạo manifest và file có SHA-256 trong public/question-bank-assets. npm run build gọi tự động. Không sửa thư mục sinh ra. Thêm/sửa JSON rồi commit/deploy.
Schema v1: grade, subject, level, schemaVersion:1, questions (20–4000). Mỗi câu có id duy nhất, topic, text, bốn options khác nhau, correct (0–3), explanation; context, speech, visual tùy chọn. Ít nhất 5 chủ đề mỗi chủ đề có 4 câu.
Hình: diagram-v1 (SVG render từ dữ liệu, không cần ảnh file) hoặc image-v1 với src /question-images/<key>/<id>.webp và alt. PNG/JPEG/WebP tối đa 2 MiB; build kiểm tra file và hash nội dung ảnh. Xem public/question-images/README.md.
Speech: segments vi-VN/en-US, readOptions, tùy chọn mode/fallbackText/optionLabels/optionSegments. Đáp án công khai, không lưu dữ liệu trẻ em. Validate cấu trúc không đảm bảo đúng kiến thức.
OFF: bank tự sinh. ON: dùng file static nếu manifest có lựa chọn, nếu không dùng bank tự sinh. File lỗi/mất khi đã có trong manifest báo lỗi thay vì âm thầm đổi nguồn. Game camera không thay đổi.
Config public cache 60 giây; manifest revalidate; file hash immutable; RAM LRU 4 bộ, không dùng Cache API D1. Tab cũ có endpoint tương thích nhưng không đọc payload D1.
Local: npm ci; npm run db:local; npm run check; npx wrangler deploy --dry-run --outdir .wrangler/study-dry; node tests/study-question-worker.integration.mjs .wrangler/study-dry/index.js
