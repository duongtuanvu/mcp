# LinSuMi Cloud Monitor

Cloud Monitor là ứng dụng React 19 chạy trên Cloudflare Workers, kết nối với PC Agent Windows bằng các phiên đã xác thực. LinSuMi có trang Home công khai, Login/2FA, Chat, Workflow của từng user, Settings, nhật ký Job/token, quyền Browser/Desktop theo từng Job, và các API quản lý thiết bị.

## Code

- `frontend/src/main.tsx`, `frontend/src/ReactViews.jsx`, `frontend/src/useMonitorApp.jsx` — frontend hiện hành.
- `frontend/src/PublicLanding.jsx` — Home, hướng dẫn cài/ sử dụng công khai.
- `src/worker.mjs` — backend Worker.
- `src/ai-jobs-api.mjs`, `src/ai-websocket-api.mjs` — Job, WebSocket và PC Agent đã xác thực.
- `src/setup-api.mjs`, `client/setup-monitor.mjs` — tạo/liên kết tài khoản lần cài đầu, đăng nhập một lần qua ticket và đổi username/password bắt buộc.
- `src/workflow-api.mjs` — Workflow tự do và hướng dẫn Admin; bản chụp Workflow lưu trong Job.
- `src/ai-models-api.mjs` — model Provider và lựa chọn theo user.

Các mock frontend chỉ phục vụ thử nghiệm, không chứng minh tính sẵn sàng của Cloudflare production hay thiết bị thật.

## Development và kiểm thử

```bash
npm ci --prefix cloud-monitor --ignore-scripts --no-audit --no-fund
npm run test:frontend --prefix cloud-monitor
node --test cloud-monitor/test/ai-models.test.mjs
node --test cloud-monitor/test/workflows.test.mjs
```

Vite build React vào `cloud-monitor/public/` trước khi deploy Worker. Không dùng controller cũ `public/ui-v4-live.mjs` làm entrypoint chính; các màn hình đều do React render.

## Triển khai

Cloudflare Worker yêu cầu D1 Monitor và các binding/secret phù hợp với cấu hình hiện hành. Hãy kiểm tra migration theo thực tế database trước khi deploy; không chạy lặp những lệnh `ALTER TABLE` đã được áp dụng. Job Browser/Desktop phụ thuộc vào công tắc quyền PC và Agent đang online; không dùng hướng dẫn cài đặt source cho người dùng cuối.

**Các thành phần Core kế thừa vẫn được `packaging/setup-v4.ps1` gọi đến.** Dọn dẹp source không được loại bỏ chúng nếu chưa có thay thế đã kiểm thử.
