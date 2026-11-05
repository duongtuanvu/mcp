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


## Quản lý khóa và Secrets (Admin / DevOps)

**Chỉ lưu tên biến trong README; tuyệt đối không commit giá trị private key, API key hoặc token.** Vị trí GitHub: [Actions Secrets](https://github.com/duongtuanvu/mcp/settings/secrets/actions) và [Actions Variables](https://github.com/duongtuanvu/mcp/settings/variables/actions).

### GitHub Actions — `duongtuanvu/mcp`

| Tên | Loại | Mục đích |
|---|---|---|
| `LINSUMI_STABLE_RELEASE_SIGNING_PRIVATE_PEM` | Secret | **Private Key Ed25519 (PEM PKCS#8)** ký manifest bản OTA stable. Không đưa vào EXE, Cloudflare hay source. |
| `MONITOR_RELEASE_ADMIN_KEY` | Secret | Token cho CI gọi API publish/pause/revoke release. **Cùng giá trị với Cloudflare Monitor secret cùng tên**; tối thiểu 32 ký tự. Không phải key ký số. |
| `LINSUMI_R2_ACCESS_KEY_ID` | Secret | Access Key ID của Cloudflare R2 S3 API, dùng upload EXE và update ZIP. |
| `LINSUMI_R2_SECRET_ACCESS_KEY` | Secret | Secret Access Key R2 tương ứng; chỉ cấp quyền bucket cần thiết. |
| `LINSUMI_STABLE_SIGNING_KEY_ID` | Variable | ID của Public Key production: `linsumi-prod-2026`; phải khớp `keys[].id` ở Monitor/EXE. |
| `LINSUMI_R2_PUBLISH_ENABLED` | Variable | `true` để workflow `product` upload bộ cài EXE/ZIP lên R2. |
| `LINSUMI_SIGNED_UPDATE_ENABLED` | Variable | `true` để build OTA ZIP, ký và publish manifest. **Giữ tắt cho tới khi pilot + rollback đạt**. |

`GITHUB_TOKEN` được GitHub Actions cấp sẵn, không tự tạo. Workflow tự đặt phiên bản `LINSUMI_RELEASE_VERSION=4.0.<github.run_number>`. Xem [workflow](.github/workflows/linsumi-installer.yml).

### Cloudflare Worker — `linsumi-monitor`

**Workers & Pages → linsumi-monitor → Settings → Variables and Secrets → Production**. Tạo theo loại **Secret**:

| Tên | Mục đích |
|---|---|
| `RELEASE_TRUSTED_PUBLIC_JWKS` | JSON trust store chứa **Public Key Ed25519** để xác minh chữ ký release và channel stable/staging. Nội dung tương ứng [trusted-release-keys.json](extensions/ai-runner-v4/runtime/trusted-release-keys.json). Không chứa Private Key. |
| `MONITOR_RELEASE_ADMIN_KEY` | Token bảo vệ Release Admin API; phải trùng GitHub secret cùng tên. |
| `MONITOR_BOOTSTRAP_KEY` | Token xác thực bootstrap tài khoản khởi tạo; không dùng cho OTA. |
| `MONITOR_VAULT_KEY` | Khóa AES-GCM 256-bit, Base64URL của **đúng 32 byte**, mã hóa token thiết bị và seed 2FA. **Không tự ý thay** khi còn dữ liệu mã hóa bằng khóa cũ. |
| `OPENAI_MODELS_API_KEY` | Tùy chọn: API OpenAI dùng đồng bộ catalog model trên Worker. |
| `ANTHROPIC_MODELS_API_KEY` | Tùy chọn: API Anthropic dùng đồng bộ catalog Claude. |
| `GEMINI_MODELS_API_KEY` | Tùy chọn: API Gemini dùng đồng bộ catalog Gemini. |

Ba model API key là **server-side catalog**, không đồng nghĩa API key thực thi Codex/Claude trên PC. Code hỗ trợ fallback `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`.

**Bindings (không phải secret):** `DB` → D1 `linsumi-monitor-db`; `PROVISION_DB` → D1 `linsumi-provision-db`; `AI_UPLOADS` → R2 `linsumi-files` (file AI/user giữ 3 ngày); `UPDATE_RELEASES` → R2 `linsumi-downloads` (EXE và OTA ZIP); `SCREEN_HUB`/`AI_CONNECTION_HUB` → Durable Objects. Xem [Wrangler production](cloud-monitor/wrangler.release.toml).



### Cloudflare Worker `linsumi-provisioner`

Cấu hình tại **Workers & Pages → linsumi-provisioner → Settings → Variables and Secrets**.

| Tên | Loại | Mục đích |
|---|---|---|
| `CF_API_TOKEN` | Secret | Cloudflare API token có quyền tạo/quản lý Tunnel và DNS cho PC mới. Khác R2 S3 key và release admin token. |
| `PROVISION_ADMIN_KEY` | Secret (legacy) | Token tối thiểu 32 ký tự, chỉ dùng tạo activation code cho PC cũ. Luồng tự đăng ký PC mới không yêu cầu key này. |
| `CF_ACCOUNT_ID`, `CF_ZONE_ID`, `DOMAIN` | Variables | Account, zone, tên miền; không phải bí mật, khai báo trong [wrangler.toml](cloudflare-provisioner/wrangler.toml). |
| `DB` | D1 binding | `linsumi-provision-db`, dữ liệu đăng ký thiết bị. |

Xem [hướng dẫn Provisioner](cloudflare-provisioner/README-DEPLOY.md).

### Khóa và token trên mỗi PC

| Loại | Công dụng |
|---|---|
| Device Private/Public Key **P-256** | Cặp riêng cho từng máy; private identity tại `extensions/secrets/device.json`, public key gửi tới Provisioner/Monitor để xác thực thiết bị. Không phải cặp Ed25519 ký release. |
| Cloudflare Tunnel Token | Credential riêng cho từng tunnel/PC, được provision khi cài và giữ cục bộ. |
| Gateway Token | Credential local bảo vệ MCP Gateway, không cần nhập vào GitHub hoặc Cloudflare Worker. |
| Release Public Key **Ed25519** | Trong [trusted-release-keys.json](extensions/ai-runner-v4/runtime/trusted-release-keys.json) được đóng gói EXE. Dùng xác minh chữ ký manifest trước khi kiểm tra SHA256 và áp dụng ZIP cập nhật. |



### Tạo khóa Ed25519 và trình tự thiết lập

Cặp khóa release phải sinh bằng thư viện mật mã tin cậy, ví dụ Node.js `crypto.generateKeyPairSync('ed25519')`. Xuất **Private Key** định dạng PEM PKCS#8; **Public Key** dưới dạng JWK JSON gồm `kty: "OKP"`, `crv: "Ed25519"` và `x` là Base64URL. Hai khóa **phải cùng cặp**. Nếu đã có `linsumi-prod-2026` thì dùng lại, không tạo ngẫu nhiên cặp mới với cùng ID.

1. Lưu Private Key an toàn ngoài repository; nhập toàn bộ PEM vào GitHub Actions Secret `LINSUMI_STABLE_RELEASE_SIGNING_PRIVATE_PEM`.
2. Thêm **Public JWK** (không phải PEM bí mật) vào mảng `keys` của file trust store trong EXE và Cloudflare Monitor `RELEASE_TRUSTED_PUBLIC_JWKS`. Với production đặt `channels: ["stable"]`, staging chỉ dùng `["staging"]`.
3. Đặt GitHub Variable `LINSUMI_STABLE_SIGNING_KEY_ID` trùng `keys[].id`; cấu hình `MONITOR_RELEASE_ADMIN_KEY` **giống nhau** tại GitHub và Monitor, nhưng **khác** Private Key ký số.
4. Thiết lập R2 S3 credentials; kiểm thử ký và xác minh bằng public key, từ chối manifest giả, upload/download, cập nhật trên PC pilot, rollback, log và restart sau khi job hoàn tất.
5. Chỉ khi thử nghiệm Windows thật thành công mới bật `LINSUMI_SIGNED_UPDATE_ENABLED=true` trên `product`.

**Xoay khóa:** Release admin token phải cập nhật đồng bộ GitHub và Monitor. Khóa R2 và CF API token thay tại hệ thống cấp rồi kiểm tra quyền. **Không thay `MONITOR_VAULT_KEY` khi chưa backup và có kế hoạch giải mã/mã hóa lại.** Rotate Ed25519 phải phân phối Public Key mới đến PC trước khi bỏ tin khóa cũ.

**Lưu ý:** Merge `develop` → `product` chỉ giúp build/publish bản EXE lên R2; không đồng nghĩa PC đang cài bản cũ được tự update. Máy chưa có `core-updater.mjs` và Public Key production phải nâng cấp một lần lên EXE mới. Chỉ sau đó mới có thể kiểm chứng Auto Update không cần UAC.

Xem thêm [quy trình Auto Update](docs/v4/PRODUCTION-AUTO-UPDATE.md) và [giao thức release](extensions/ai-runner-v4/lib/release-protocol.mjs).
