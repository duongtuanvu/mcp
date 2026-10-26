# Cloudflare Provisioning Worker — V2

> **One-click auto-registration đã thay thế activation-code cho bộ cài mới.** Giữ API activation cũ để tương thích thiết bị legacy. Mọi máy mới đều được phép đăng ký; không có phê duyệt admin từng PC.

## Deploy phiên bản auto-registration (bắt buộc trước ZIP mới)

1. Backup Worker/D1 đang chạy. **Không xóa activation_codes, tunnel hiện có, DNS gốc hoặc mcp.linhsumi.io.vn.**
2. Chạy migration D1 additive **trước** deploy Worker mới. Hai bảng được bổ sung: device_registrations và registration_challenges (unique device_id, tunnel_id, challenge_id).
3. Deploy source mới. Worker yêu cầu D1 DB, CF_API_TOKEN, CF_ACCOUNT_ID, CF_ZONE_ID, DOMAIN; bản Setup mới không cần PROVISION_ADMIN_KEY.
4. Test POST /api/challenge với Device ID/Public Key hợp lệ, rồi POST /api/register với chữ ký P-256. Một lần Setup tạo một Tunnel; lần sau cùng identity trả cùng Tunnel. Tránh tạo Tunnel test thật nếu không có quy trình dọn dẹp.

~~~powershell
cd D:\mcp-all-in-one-v2\cloudflare-provisioner
npx wrangler d1 execute mcp-device-provisioning --remote --file=./migration-auto-register.sql
npx wrangler deploy
~~~

**Giới hạn chống spam hiện tại:** max 50 device IDs mới cho cả account, max 3 device IDs mới/IP/ngày, max 30 challenges/IP/giờ với máy chưa biết và 500 challenges/IP/giờ cho máy đã có khớp Device ID/Public Key. Setup tự retry bằng key cũ khi có lỗi; xóa Private Key/mất thư mục cài sẽ bị coi là một device khác. Đây là public API nên quota không ngăn hoàn toàn một kẻ lạm dụng qua IP khác nhau; theo dõi D1/Cloudflare để không hết quota.

**Giao thức mới:**
- POST /api/challenge: {deviceId, publicKey: {kty:"EC",crv:"P-256",x,y}} → {challengeId,nonce,expiresAt}.
- Client ký message UTF-8 mcp-v2-register-v1 + LF + deviceId + LF + gatewayPort + LF + challengeId + LF + nonce + LF bằng Private Key ECDSA SHA-256, chữ ký P1363 (64 bytes) base64url.
- POST /api/register: {deviceId,publicKey,gatewayPort,challengeId,nonce,signature} → {hostname,mcpUrl,tunnelId,tunnelToken,gatewayPort,reused}.
- Challenge được consume một lần trong D1. Worker lưu **Public Key**, hash key và Device ID; **không bao giờ nhận Private Key**. Tunnel Token chỉ gửi qua HTTPS cho client chứng minh sở hữu key.

**Thứ tự nâng cấp:** D1 migration → Worker deploy → ZIP one-click. Deploy Worker trước khi migration sẽ làm /api/challenge thất bại. Rollback bằng cách deploy lại Worker cũ; để nguyên bảng D1 đã bổ sung là an toàn. Các tunnel/activation_code cũ không bị migration thay đổi.

## Legacy / Admin activation (chỉ máy cũ)

> **Deploy manually in the Cloudflare account that owns `linhsumi.io.vn`.** This component provisions tunnels; it does not handle MCP requests.

## Before deployment

1. Ensure `setup.linhsumi.io.vn` is not already assigned to a different service, and `mcp.linhsumi.io.vn` / Tunnel `mcp-all-in-one` on PC1 remain untouched.
2. Log in to Cloudflare from an **admin** terminal using `npx wrangler login`. Never put Cloudflare admin credentials inside `MCP-Setup.exe`.
3. Create an **API token** scoped to your Cloudflare account and this zone. Minimum permissions: Cloudflare Tunnel Write and DNS Edit.
4. Create a D1 database:
   ```powershell
   cd cloudflare-provisioner
   npx wrangler d1 create mcp-device-provisioning
   ```
5. The Account ID `cdadc931cb2764297764e70159c2710c` and Zone ID `656ac7dceb42bcfc1d3b065b06689a87` are already configured as non-secret Wrangler variables. Add the **D1 UUID** returned by Cloudflare to `wrangler.toml` (uncomment the existing D1 binding template). Do not leave an example database ID.
   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "mcp-device-provisioning"
   database_id = "<ACTUAL_D1_DATABASE_UUID>"
   ```
6. Initialize D1 remotely:
   ```powershell
   npx wrangler d1 execute mcp-device-provisioning --remote --file=./schema.sql
   ```
7. Create **only two Worker secrets** (the commands prompt for their values; never save these in source or logs):
   ```powershell
   npx wrangler secret put CF_API_TOKEN
   npx wrangler secret put PROVISION_ADMIN_KEY
   ```
   The **PROVISION_ADMIN_KEY** must be an independent, randomly generated 32+ character secret for issuing activation codes; it is **not** the Cloudflare API token. The Account ID and Zone ID are already bound under `[vars]` in `wrangler.toml`, so do not upload them as secrets. The Tunnel/DNS API token is *not* necessarily authorized to deploy the Worker or manage D1; use `npx wrangler login` with the Cloudflare account administrator for deployment.
8. Deploy:
   ```powershell
   npx wrangler deploy
   ```
   The custom-domain route provisions `setup.linhsumi.io.vn`, not `mcp.linhsumi.io.vn`.

## One-time activation

Issue a code from a trusted administrator machine. Never paste the admin secret into chat or an installer:
```powershell
$adminKey = Read-Host 'Provision admin key'
$result = Invoke-RestMethod -Uri 'https://setup.linhsumi.io.vn/admin/activation' -Method Post -Headers @{Authorization = "Bearer $adminKey"}
$result.activationCode
```
Provide that **single-use** code to the PC2 installer. Each installer generates a distinct UUID, and the Worker creates `pc-<uuid>.linhsumi.io.vn`, with a new Tunnel ID. The installer copies only the device-specific Tunnel token into its protected local config. OAuth passphrase is generated **on PC2** and entered at the local OAuth sign-in screen for Claude Web/Cursor Web.

## Important boundaries

- Do **not** distribute `cloudflare-provisioner/`, `wrangler.toml`, the D1 database ID, admin key, or global Cloudflare API token in the public installer.
- Do **not** reuse the PC1 Tunnel token, UUID, `mcp.linhsumi.io.vn` or OAuth secrets.
- Each new V2 PC picks **8386** if available, otherwise the next free port in **8386–49151**, saving its choice in `mcp-gateway/gateway-port.json`. The installer sends `gatewayPort` to the Worker, which points *that PC's* Tunnel at `http://127.0.0.1:<port>`. The Dashboard remains private at `127.0.0.1:8888`. Never forward the Dashboard.
- Existing installations keep their saved Gateway port. If another application later occupies it, startup fails rather than silently changing the remote Tunnel origin. The live PC1 MCP at 31876 and V2 side-by-side test at 31877 are not migrated.
- DNS and Tunnel creation are scoped to the **same** Cloudflare account and domain. Worker/D1 can incur provider charges subject to your plan and usage.
- Retry behavior is idempotent when a tunnel has already been recorded. If the D1 write fails after Tunnel creation, the Worker also searches Cloudflare by deterministic Tunnel name and reuses a single matching remotely-managed Tunnel. Ambiguous duplicate names stop provisioning and require admin review.
- The current code does not implement device revocation/deprovisioning or per-tool OAuth scopes. Do not give activation codes to untrusted recipients.
- The PC2 integration is **not** production-verified until a real D1, Worker, Tunnel, DNS, OAuth and MCP tool call pass end-to-end.
