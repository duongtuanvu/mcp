# MCP All-in-One V2 — README: One-Click Setup và Hybrid Windows

> Cập nhật: 26/10/2026. Setup **không cần activation code, không Admin approve từng máy**. Có một bước triển khai Worker/D1 bởi chủ tài khoản Cloudflare trước khi phát hành bộ cài mới.

## AI API Usage & Cost Control Policy (LinSuMi V4 / Codex)

Applies to **Cursor**, **Codex SDK**, **CLI**, **test runners**, and any agent working in this repository.

- **No paid LLM calls** unless strictly necessary; prefer static analysis, unit tests, mocks, and direct HTTP/MCP tests.
- **Model:** only **`gpt-5.6-terra`** when an OpenAI API call is unavoidable — no silent fallback.
- **Approval:** each paid run needs user-confirmed purpose, budget (tokens, USD, calls, duration), and model — a key in `.env` is not permission.
- **Default Phase 0:** `npm run p0` runs **free** tests only; paid Codex tests use `npm run p0:ai` with `LINSUMI_P0_AI_APPROVAL`.

Full rules: **[docs/v4/AI-API-USAGE-POLICY.md](./docs/v4/AI-API-USAGE-POLICY.md)**. V4 runner docs: **[extensions/ai-runner-v4/README.md](./extensions/ai-runner-v4/README.md)**.

**LinSuMi V4 (branch `v4`):** Cloud job API + Dashboard AI Chat + outbound PC agent (`extensions/ai-runner-v4/client/pc-agent.mjs`). Readiness: **[docs/v4/INTEGRATION-READINESS.md](./docs/v4/INTEGRATION-READINESS.md)**. Opt-in startup: `LINSUMI_V4_AGENT=1`. Mock runs: `LINSUMI_RUNNER_MOCK_CODEX=1`.

## 1. Kiến trúc

Sơ đồ tổng thể, trạng thái pre-login/post-login và luồng thiết bị được lưu tại [ARCHITECTURE-V2.md](./ARCHITECTURE-V2.md).

| Thành phần | Trạng thái | Nhiệm vụ |
|---|---|---|
| MCP Gateway + Core Aggregator | Windows Service `MCPAllInOneV2Core`, Session 0 / LocalService | File, Terminal, Git, Database; chạy trước login |
| Cloudflare Tunnel riêng của từng máy | Process chạy nền theo Core Service | Public HTTPS trỏ tới Gateway localhost |
| Desktop / Browser Agent | Interactive Windows user session | Screenshot, Click, Type và Browser GUI, chỉ sau login |
| GUI Bridge | HTTP 127.0.0.1 + bearer token/ACL | Chuyển Desktop/Browser calls từ Gateway sang GUI Agent |
| Provisioning Worker + D1 | Cloudflare, chỉ phục vụ đăng ký | Tạo và khôi phục per-device Tunnel/DNS |
| Dashboard | localhost:8888 (bản cài thường); localhost:18888 (test song song) | Control Center hiển thị MCP URL, OAuth passphrase, trạng thái và tab hướng dẫn ChatGPT/Claude/Cursor |

PC1 MCP gốc tại `D:\mcp`, port `31876`, domain `mcp.linhsumi.io.vn` **không bị sửa**. PC1 V2 test tại port `31877` là môi trường riêng.

## 2. Quy trình đăng ký hoàn toàn tự động

Người dùng chỉ double-click **`setup.cmd`**. Chương trình tự tải dependencies, chọn Gateway port, tạo **Device ID và ECDSA P-256 Private/Public Key**. Private Key chỉ lưu trong `extensions/secrets/device.json` (ACL Windows), không gửi lên Cloudflare.

1. Setup gọi `POST /api/challenge` với Device ID + Public Key. Worker phát challenge ngẫu nhiên, hết hạn sau 180 giây.
2. PC ký chuỗi challenge + Device ID + Gateway Port bằng Private Key.
3. Setup gửi `POST /api/register` kèm Public Key, chữ ký, challenge, Device ID và port.
4. Worker xác minh chữ ký và đánh dấu challenge **đã sử dụng** (không replay được).
5. D1 ràng buộc duy nhất **Device ID → Public Key → Tunnel ID → Gateway Port**. Nếu là lần đầu, Worker dùng `CF_API_TOKEN` của Worker để tạo Cloudflare Tunnel, ingress và CNAME DNS.
6. Nếu Device ID đã đăng ký và Public Key khớp, Worker **trả về đúng Tunnel cũ**, không tạo Tunnel mới. Nếu cài đặt đã hoàn thành trên PC, Setup bỏ qua API.
7. Setup lưu Tunnel Token và OAuth riêng, cài Windows Service (Windows có thể yêu cầu UAC) và shortcut GUI Agent tự chạy ẩn sau login.

**Không còn file `activation-code.txt` trong quy trình cài.** `PROVISION_ADMIN_KEY` chỉ bảo vệ API quản trị/activation cũ, không đặt trong Setup. `CF_API_TOKEN` không được gửi xuống PC.

### Tính idempotent và giới hạn quan trọng

- Chạy lại `setup.cmd` 2, 10 hay 100 lần **trong cùng thư mục**, vẫn dùng lại `extensions/secrets/device.json` và `gateway-port.json`, vì vậy chỉ có một Tunnel/CNAME.
- Khi lỗi mạng giữa chừng, không xóa identity; chạy lại Setup để retry cùng Device ID. Worker tìm lại Tunnel đã tạo theo tên cố định nếu D1 chưa kịp lưu.
- Nếu **xóa toàn bộ thư mục, format PC hoặc giải nén sang thư mục mới** mà không khôi phục Private Key cũ, Worker không thể biết đó là cùng máy vật lý. Hiện chưa có machine-wide identity/TPM enrollment.
- Public API cho phép **bất kỳ PC nào** đăng ký, kể cả người lạ có biết URL; chữ ký chống giả mạo danh tính đã có, không giới hạn đối tượng mới được phép đăng ký. Có quota: **50 device mới tổng**, **3 device mới mỗi IP/ngày**, **30 challenge/IP/giờ** (500 đối với danh tính đã tồn tại). Khi vượt quota sẽ trả HTTP 429.

## 3. Cloudflare — triển khai lần đầu bởi quản trị viên

**Bắt buộc cập nhật D1 và Worker trước khi sử dụng ZIP mới.** Worker cũ chỉ hiểu activation code, không có các API mới. Migration mới bảo toàn dữ liệu của bảng `activation_codes` và Tunnel đã cấp.

1. Trên máy quản trị Cloudflare đã đăng nhập Wrangler, backup cấu hình và D1.
2. Chạy migration additive tạo `device_registrations` và `registration_challenges`, **trước khi deploy Worker**.
3. Deploy `cloudflare-provisioner/src/worker.mjs` phiên bản mới.
4. Xác nhận secret `CF_API_TOKEN` chỉ có Account → Tunnel → Edit và Zone → DNS → Edit; cùng cấu hình `CF_ACCOUNT_ID`, `CF_ZONE_ID`, `DOMAIN`, D1 binding `DB`.
5. Worker vẫn giữ API cũ `/admin/activation` và `/api/provision` để tương thích thiết bị legacy; Setup mới không gọi API này.

```powershell
cd D:\mcp-all-in-one-v2\cloudflare-provisioner
npx wrangler d1 execute mcp-device-provisioning --remote --file=./migration-auto-register.sql
npx wrangler deploy
```

Chi tiết triển khai trong `cloudflare-provisioner/README-DEPLOY.md` (chỉ nằm ở source quản trị, **không** đóng gói vào ZIP user). **Không để CF_API_TOKEN hay PROVISION_ADMIN_KEY trong ZIP.**

## 4. Chuẩn bị PC mới

- Windows 10/11 x64, kết nối Internet và quyền xác nhận UAC cài service.
- Giải nén ZIP vào **thư mục cố định** như `C:\MCP-All-in-One-V2`; không dùng folder production `D:\mcp`, không chạy từ Downloads/Temp.
- **Không cần cài Node trước:** `installer/bootstrap-windows.ps1` có thể tải Node.js portable 20+ với SHA-256 từ nodejs.org. Setup sẽ tải npm dependencies, uv/Python Windows-MCP, cloudflared và WinSW; vì vậy **ZIP clean không chạy offline**.
- WinSW dựa trên .NET Framework tương thích, Windows Service chạy dưới `LocalService`. File/Terminal trước login chỉ truy cập những nơi LocalService được cấp quyền.
- Gateway mặc định `127.0.0.1:8386`; nếu bận khi cài mới, tự chọn tiếp đến `49151`. Sau khi provision, port cố định ở `mcp-gateway/gateway-port.json`.
- Dashboard chỉ bind `localhost:8888`, tuyệt đối không forward qua Cloudflare Tunnel.

## 5. Cài đặt một click

1. Giải nén `MCP-All-in-One-V2-Portable.zip`.
2. Double-click **`setup.cmd`**.
3. Setup tự tiến hành toàn bộ từ tải dependencies, đăng ký Worker, DNS, Tunnel, OAuth đến Windows Service/GUI Agent.
4. Chấp thuận hộp thoại **UAC** nếu Windows hiển thị. Console chỉ xuất hiện trong **lần Setup** để báo tiến độ/lỗi; Node và cloudflared sau cài **chạy ẩn**.
5. Cloud Monitor tự mở và đăng nhập. Đặt username/password của bạn để xem màn hình, nhật ký, MCP URL và token. Control Center cũ tại `http://localhost:8888` vẫn dùng được khi cần cài đặt OAuth.
6. Chạy lại `setup.cmd` tại **chính folder này** nếu muốn repair/retry. Không xóa identity, không lấy Device Key từ PC khác.

## 6. Trạng thái Windows

| Windows | Gateway/Tunnel/Core | Desktop/Browser GUI |
|---|---|---|
| Boot chưa login | Service tự chạy (thiết kế, cần test trên PC2) | Không |
| Đã login | Hoạt động | GUI Agent tự chạy ẩn |
| Lock screen | Hoạt động | Có thể bị Windows hạn chế |
| Logoff | Hoạt động | GUI Agent offline |
| Internet gián đoạn | Core local có thể chạy, remote mất kết nối | Tùy user session |

LocalService không mặc nhiên đọc được thư mục user, mapped drives, SSH key, OneDrive hoặc credential helper. **Không đổi service sang LocalSystem** để xử lý thiếu quyền; chỉ cấp NTFS/credential tối thiểu.

## 7. Kiểm tra sau cài

```powershell
sc.exe query MCPAllInOneV2Core
sc.exe qc MCPAllInOneV2Core
Get-Content .\mcp-gateway\gateway-port.json
Invoke-RestMethod http://127.0.0.1:8386/health
Get-Content .\logs\gateway-process.log -Tail 40
Get-Content .\logs\cloudflare-tunnel.log -Tail 40
```

Đọc hostname trong `extensions/provision/device-info.json` rồi thử HTTPS `/health` và gọi MCP `tools/list`/Core File tool có xác thực. HTTP 200 health **chưa đủ** để chứng minh AI client hoạt động.

Checklist PC2: cài mới one-click → Setup lần hai vẫn một Tunnel → reboot **chưa login** và thử Core tool từ máy khác → login kiểm tra Desktop/Browser tools xuất hiện → logout Core còn chạy → kiểm tra Cloudflare reconnect/không tạo duplicate → xác minh MCP gốc không ảnh hưởng.

## 8. Khắc phục lỗi

| Vấn đề | Cách xử lý |
|---|---|
| 404 khi gọi `/api/challenge` | Cloudflare Worker mới chưa deploy; cần migrate D1 và deploy |
| HTTP 429 | Chạm quota global/IP hoặc rate limit challenge; kiểm tra D1/Worker |
| 403 challenge_expired_or_used | Challenge đã dùng/hết hạn; chạy lại Setup cùng identity |
| 403 device_identity_mismatch | Cùng Device ID nhưng khác Public Key; khôi phục Private Key đúng |
| 409 registered_port_mismatch | Port đã gắn Tunnel; không thay port âm thầm |
| Network error/502 lúc provisioning | Chạy lại Setup ở thư mục cũ; Worker cố khôi phục Tunnel |
| Cài ở folder mới tự tạo thiết bị khác | Identity không được copy sang; khôi phục backup đúng máy |
| Windows Service không chạy | UAC, .NET, WinSW, LocalService ACL, Event Viewer |
| Core chạy nhưng File/Git lỗi access denied | Quyền tài khoản LocalService; cấp quyền NTFS tối thiểu |
| Desktop/Browser tools không có | Login Windows, kiểm tra GUI Agent, reconnect AI client |
| Tunnel 502/1033 | Kiểm tra Cloudflared log, Gateway port, CNAME và ingress |
| /mcp trả 401 | OAuth hoặc Bearer token không khớp hostname |
| Dashboard 8888 bận | Xử lý conflict loopback, không expose Dashboard |

**Không chia sẻ bí mật:** `extensions/secrets/device.json` chứa Private Key, `https-tunnel/secrets` chứa Tunnel Token, `runtime/gui-agent/gui-agent.json` chứa GUI bearer, `mcp-local/.env` có thể có DB credentials. Không đưa chúng vào bản ZIP, chat hoặc Git.

## 9. Update, gỡ cài và build clean ZIP

Không giải nén bản cập nhật **đè trực tiếp** lên folder đang chạy mà không backup identity/Tunnel/OAuth/port. Muốn gỡ V2, stop/uninstall **đúng service `MCPAllInOneV2Core`** rồi xóa shortcut. **Cloudflare DNS/Tunnel/D1 chưa tự thu hồi**; admin phải xác định chính xác thiết bị trước khi xóa.

Build source ZIP:

```powershell
cd D:\mcp-all-in-one-v2
powershell -NoProfile -ExecutionPolicy Bypass -File .\packaging\build-v2.ps1
```

Output: `packaging/dist/MCP-All-in-One-V2-Portable.zip`. Bộ đóng gói loại bỏ `runtime`, `logs`, `node_modules`, `secrets`, `.env`, `gateway-port.json`, browser profiles, binaries và Cloudflare Worker admin sources. Stage manifest kèm hash từng entry ở máy build.

## 10. Kết quả test và giới hạn

Đã kiểm thử: 100 lần register cùng identity vẫn một Tunnel; chống replay challenge; chống key substitution; retry khi lỗi; quota, concurrent registration; Setup chạy lại giữ key và Tunnel; legacy completed identity không thay đổi; Hybrid Gateway Core/GUI đã test riêng trên PC1.

### Live E2E — 22/10/2026

- PASS với Cloudflare thật: POST /api/challenge → ECDSA signature → POST /api/register → Worker cấp Tunnel/CNAME/ingress. Đăng ký 4 lần cùng danh tính chỉ dùng **một Tunnel**, D1 có 1 device row, 1 distinct tunnel, phase=ready.
- PASS Cloudflare Tunnel thật: cloudflared sử dụng token từ Worker kết nối, HTTPS GET /health, MCP JSON-RPC initialize và tools/list xuyên Tunnel tới origin mock tại localhost:8386. Sau thử nghiệm, origin và cloudflared test đã dừng, cổng 8386 trống.
- PASS code activation **được giải nén từ chính ZIP phát hành**: tạo HTTPS settings, lưu Cloudflare Tunnel Token, device-info, OAuth config và passphrase. Chạy lại không cấp thêm Tunnel. Vì chạy test trên PC1 đang có service thật, chỉ bản copy thử nghiệm được stub bước kiểm tra Cloudflared Windows Service; cần PC2 để kiểm thử thực tế bước cài service/UAC/reboot.
- FIX LIVE: trước đó Worker buộc IP ở request xin challenge và request đăng ký phải giống nhau, dẫn đến 403 challenge_expired_or_used; đã bỏ điều kiện IP ở bước consume challenge **nhưng vẫn giữ hạn mức cấp challenge theo IP**, chạy regression và deploy lại Worker thành công.
- Tài nguyên test còn trên Cloudflare để có thể retry không phát sinh thiết bị mới: Device ID `604d7611-f0f8-4f37-9ecb-6bb8f8b0cce2`; Tunnel ID `e0a5c3e1-d049-47bf-b93b-331257956643`; hostname `pc-604d7611f0f84f379ecb6bb8f8b0cce2.linhsumi.io.vn`. Credentials test chỉ nằm trong runtime/live-register-smoke.json của PC1, không nằm trong ZIP; chiếm 1/50 suất đăng ký. Khi không dùng nữa, cần xóa Tunnel + DNS + D1 bằng tài khoản quản trị Cloudflare.
- Chưa nghiệm thu: **double-click setup.cmd trên PC2 thật**, Windows Service LocalService pre-login qua reboot, GUI Agent Desktop/Browser và OAuth trên ChatGPT/Claude. DNSSEC/web client nằm ngoài phạm vi kiểm thử này.


**Chưa nghiệm thu:** Worker/D1 mới đã được triển khai thật trên Cloudflare, ZIP cài mới trên PC2, Service chạy pre-login qua reboot, GUI Browser đầy đủ qua Hybrid. Chỉ đánh dấu production-ready khi toàn bộ E2E checklist mục 7 PASS.

## LinSuMi V4 — local integration and Windows package

The V4 flow is implemented from Dashboard through Worker/D1, signed PC Agent, Local Runner and Codex SDK to the existing MCP stack. Free integration uses MockCodexProvider and a local Worker/D1 emulator; the browser acceptance test launches disposable headless Chrome. See [V4 integration readiness](docs/v4/INTEGRATION-READINESS.md) and [Windows package](packaging/README-V4.md). Staging deployment, full Windows base install and real Codex E2E remain separate acceptance gates. No OpenAI API run is part of the free suite.

## Cloud Monitor tích hợp setup — 26/10/2026

Nhấp setup.cmd: setup giữ nguyên các bước cài MCP, tự tạo tài khoản Monitor và mở trang đã đăng nhập tại https://linsumi-monitor-v2.duongvu291088.workers.dev. Không cần mã ghép, bật cờ môi trường hay mở Monitor Control để kích hoạt.

Lần đầu, trang yêu cầu đổi cả username và password (18–128 ký tự). Lưu xong vẫn đăng nhập. URL MCP hiển thị ngay; token riêng của PC được che và chỉ cho hiện/sao chép sau khi hoàn tất đổi tài khoản. Mật khẩu do user chọn không được lưu trên PC; khóa setup, token và mã dự phòng được Windows DPAPI bảo vệ theo user.

Home hiển thị màn hình PC và 5 nhật ký gần nhất. Vào trang sẽ chờ nút Play; bấm Play mới bắt đầu chụp/truyền ảnh. Khi đang xem, nút ẩn đi; chạm ảnh để hiện Pause và bấm để dừng. Không có ô Monitor nổi trên PC. Đổi PC, rời Home, ẩn tab hoặc đăng xuất sẽ dừng phiên xem; quay lại bấm Play để tiếp tục. Khóa máy hoặc tắt chia sẻ cục bộ vẫn chặn hình ảnh. Ảnh gần nhất chỉ ở RAM, không lưu lịch sử; khoảng một hình/giây, tối đa rộng 1280px.

Giao diện có Home, Activity, AI, Devices và Settings; giao diện sáng/tối được ghi nhớ. Fullscreen tự chuyển bố cục ngang, thử khóa hướng màn hình khi trình duyệt hỗ trợ và có phương án CSS khi không hỗ trợ. Settings chứa URL MCP/token và hướng dẫn ChatGPT/Claude/Cursor với 12 hình minh họa từ V2 cũ. Thời gian/ngày ở bên phải log, ngay trước nút ba chấm.

Nhật ký dùng mô tả như “Đang nhập dữ liệu vào ô A2”. AI có thể gửi ngữ cảnh an toàn trong _monitor (ứng dụng, thao tác, địa chỉ ô); Gateway loại bỏ trường này trước khi gọi tool. Observe chỉ ghi đang kiểm tra. Thao tác gõ thông thường không tự được coi là đã xác minh dữ liệu ô. Không tải prompt, text đã nhập, tham số hay kết quả tool trong nhật ký.

Màn hình và GUI cần phiên Windows user đang đăng nhập. MCP Core/tunnel giữ mô hình service cũ. Nhật ký cập nhật 4 giây, heartbeat 15 giây, mất tín hiệu 45 giây; lưu nhật ký tối đa 7 ngày. Tên ứng dụng AI do client khai báo. Monitor chỉ xem, không điều khiển PC.

Cloud Monitor dùng Worker/DB tài khoản riêng. Registry đăng ký MCP hiện có chỉ dùng để đọc xác thực qua lớp chặn ghi. Staging dùng registry thử nghiệm tách biệt. MCP gốc tại D:/mcp được giữ nguyên. R4 là bản cài nghiệm thu song song; bản cập nhật Live chỉ thay Screen Agent của R4, giữ nguyên Core/GUI/tunnel và tài khoản.

Đã kiểm thử: 31 Monitor + 16 Gateway; setup client/Windows DPAPI/trình duyệt desktop-mobile; Play/Pause, quyền sở hữu, hết hạn phiên, yêu cầu trễ, 5 log trên mobile, fullscreen ngang và hướng dẫn; Gateway gửi mô tả A2; hai D1 local với Worker/Durable Object thật. Setup.cmd và chạy lại đã nghiệm thu trên thư mục R4 sạch ở Windows hiện tại. Chưa nghiệm thu Windows OS sạch, reboot/lock thực tế hoặc điện thoại vật lý. Chi tiết trong cloud-monitor/LIVE-STATUS.md; ZIP không chứa backend, dữ liệu máy hay fixture.
