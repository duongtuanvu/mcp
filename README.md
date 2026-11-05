# LinSuMi

LinSuMi là ứng dụng trợ lý AI kết nối Cloud Monitor với máy tính Windows để thực hiện các công việc theo yêu cầu. Trên web, user có Chat, Workflow, lựa chọn model, theo dõi Job và nhật ký sử dụng; khi bật quyền PC, Agent có thể dùng công cụ Browser/Desktop trong phiên Windows đã đăng nhập.

## Cài LinSuMi (người dùng)

**Bản phát hành Windows chính thức dùng file EXE.**

1. Tải **LinSuMi Setup.exe** từ kênh phát hành đáng tin cậy.
2. Nhấp đúp bộ cài và chọn **Yes** khi Windows yêu cầu quyền UAC.
3. LinSuMi cài các thành phần và kết nối PC tự động. Khi hoàn tất, trang web LinSuMi tự mở.
4. Ở lần sử dụng đầu, đặt **tên đăng nhập mới**, **mật khẩu mới**, xác nhận mật khẩu, rồi chọn **Hoàn tất thiết lập**.
5. Tiếp tục sử dụng Chat hoặc đăng nhập bằng thông tin mới trên thiết bị khác.

Không cần cấu hình Monitor URL, Provisioner, CLI, Node.js hay Python thủ công. PC cần đang bật, kết nối Internet và Agent hoạt động để xử lý những nhiệm vụ trên máy tính.

> **Lưu ý:** Các công cụ Browser/Desktop chỉ được dùng khi user bật quyền PC trong Chat. Workflow thực hiện lần lượt theo hướng dẫn AI; việc tự dừng khi kết quả không chắc chắn mang tính best effort.

## Source & development

Nhánh phát triển hiện tại: `develop` (phát hành: `product`). Nhánh `v4-backup` là bản chụp nguyên trạng trước đợt cleanup; không thay đổi nhánh backup trong quá trình dọn.

- **Windows EXE**: `packaging/MCP-Setup-V4.iss` gọi `packaging/setup-v4.ps1`.
- **Build EXE**: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\build-v4.ps1 -BuildExe` (Windows x64, Inno Setup 6).
- **Core/GUI compatibility**: `setup-v4.ps1` dùng chung `extensions/setup/install-common.ps1`; `extensions/setup-v2.ps1` được giữ làm compatibility entrypoint; **không được xóa** các module nền tảng chỉ vì có tên V2.
- **Runner**: `extensions/ai-runner-v4/` (Codex SDK + Claude Agent SDK, PC Agent, tools, skills).
- **Frontend/Cloud Monitor**: `cloud-monitor/frontend/` và `cloud-monitor/src/`.
- **Provisioning**: `cloudflare-provisioner/`.
- **Kiểm thử**: `npm run test:frontend --prefix cloud-monitor`, `node --test packaging/release-hygiene.test.mjs`; kiểm thử Windows EXE trong `packaging/test-v4.ps1`.
- **Nội bộ**: `packaging/README-V4.md`, `cloud-monitor/README.md`, `docs/v4/`.

Release cần build frontend, các migration Cloudflare D1 và kiểm chứng EXE trên Windows trước khi phân phối; chỉ chạy migration còn thiếu theo lịch sử DB hiện hữu. Các thử nghiệm `extensions/ai-runner-v4/spikes/` phục vụ CI/PoC, **không được đóng gói** vào EXE.

Báo cáo refactor và dual runtime: [docs/v4/DUAL-RUNTIME-IMPLEMENTATION.md](docs/v4/DUAL-RUNTIME-IMPLEMENTATION.md).
