# LinSuMi — Hướng dẫn nhanh

## Cài đặt

1. Chạy bộ cài **LinSuMi Setup.exe** bằng cách nhấp đúp.
2. Nếu Windows hỏi quyền thay đổi hệ thống (UAC), chọn **Yes**.
3. LinSuMi tự cài đặt, kết nối máy tính và mở trang LinSuMi trên trình duyệt.
4. Ở lần đầu, nhập **tên đăng nhập mới**, **mật khẩu mới**, nhập lại mật khẩu để xác nhận và chọn **Hoàn tất thiết lập**.
5. Bắt đầu dùng Chat. Các lần sau có thể đăng nhập bằng thông tin vừa tạo.

PC cần bật và kết nối Internet để AI thực hiện nhiệm vụ trên máy. Khi cần thao tác Browser/Desktop, bật quyền PC trong Chat trước khi gửi.

Nếu cài đặt bị gián đoạn, giữ nguyên thư mục cài và liên hệ hỗ trợ; không tự xóa dữ liệu tài khoản hoặc thiết bị.

## Khi LinSuMi Agent liên tục khởi động lại

Bản cài này có log chẩn đoán ngay cả khi Agent thoát trước khi WebSocket kết nối. Log nằm trong thư mục riêng của tài khoản Windows:

`%LOCALAPPDATA%\\LinSuMi\\Agent\\<installId>\\logs\\`

Nếu dùng bản cài cũ đã có state, log có thể nằm trong `%LOCALAPPDATA%\\LinSuMi-V4\\<installId>\\logs\\`.

- `agent-launcher.jsonl`: launcher lúc Windows đăng nhập, kết quả tạo supervisor.
- `agent-supervisor.jsonl`: PID, trạng thái khởi tạo, nguyên nhân restart, các khung lỗi kỹ thuật và WebSocket.
- `agent-supervisor.jsonl.1` đến `.3`: log đã xoay vòng (mỗi file tối đa 1 MiB).

Mở `health.json` cùng thư mục để xem `lastAgentStage`, `lastAgentExit`, `restartCount` và `cloudRequests.websocketConnected`.

Log không chứa API key, prompt, nội dung file hay stdout của AI. Vui lòng kiểm tra log trước khi chia sẻ vì đường dẫn máy tính và tên module có thể xuất hiện. Không cần xóa hoặc cài lại chỉ để lấy log.
