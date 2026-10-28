# LinSuMi V4 — Phase 7 Hardening

Ngày kiểm tra: 2026-10-28 (Asia/Bangkok). Repository: `duongtuanvu/mcp`, branch `v4`.

## Phạm vi và revision

- HEAD trước: `d303d484ad372dc79517323a1f6225203d28ac60`. Đã fetch `origin/v4`; local và remote khớp nhau trước khi sửa.
- HEAD sau: commit hardening chứa báo cáo này; hash chính xác được ghi trong phần bàn giao và có thể đọc bằng `git rev-parse HEAD`.
- Chỉ sửa source V4 và Cloud Monitor trên branch `v4`. Không sửa `main`, checkout `D:\mcp`, cấu hình/service V2 đang chạy hoặc deploy production.
- Giữ nguyên thư mục có sẵn, chưa được Git theo dõi: `cloud-monitor/test/_patchtmp/`.
- Không gọi OpenAI API có phí, không tạo tài nguyên Cloudflare. Wrangler chỉ thực hiện kiểm tra đăng nhập và build `--dry-run` cho cấu hình staging.

## Các lỗi đã sửa

### Security — P0

- `runtime/trusted-release-keys.json`, `client/release-trust.mjs`, `lib/release-protocol.mjs`, `cloud-monitor/src/release-api.mjs`: khóa fixture chỉ được tin trên staging. Stable từ chối khóa staging/test, khóa dùng chung hai channel, alias của cùng public key staging và JWK có private component. Production phải có public key riêng do Admin provision; không có production private key trong source/package/PC.
- `cloud-monitor/scripts/publish-release.mjs`: bỏ fallback sang private key fixture; Admin phải chỉ rõ đường dẫn khóa ký.
- Xác minh chữ ký trước khi dùng release ID/URL tải. Kiểm tra UUID, SemVer đúng chuẩn (kể cả prerelease), channel của installation, platform, kích thước hữu hạn, SHA-256, minimum version, pack version và chính sách rollout/rollback.
- Signed artifact và patch manifest phải trùng release ID, version, loại update và pack version. Chặn downgrade, release trùng và nội dung Skill đổi nhưng không tăng version.
- Loại bỏ bypass Doctor bằng biến môi trường. Helper không còn nhận artifact unsigned hoặc tự commit trước health check.

### Update, rollback và recovery — P0

- `client/update-agent.mjs`, `lib/update-transaction.mjs`, `extensions/hybrid/update-helper.mjs`: staging → verify → backup → activate → Doctor → commit. Mã transaction được giữ trong bộ nhớ, nên thay file helper không làm mất đường rollback của tiến trình hiện tại.
- Journal và backup được ghi trước activation. Backup toàn bộ file được thay thế hoặc xóa, ghi nhận file chưa tồn tại, SHA-256 của backup và tree digest của target bên ngoài install root. Rollback phục hồi byte gốc (kể cả file bị xóa qua `patch-manifest.deleteFiles`), xóa file mới, khôi phục version, Skills theo từng target, ledger, LKG Skill và Python runtime nếu bị tác động. Không có LKG thì báo lỗi, không nhận rollback thành công giả.
- Recovery chạy cả khi không còn release available; xử lý kill giữa activation/health check, apply một phần, rollback đang dở và trạng thái trước activation. Gate maintenance liên tiến trình ngăn job mới trong lúc update; job đang chạy giữ cùng gate. Owner record được publish nguyên tử, có thể thu hồi lock của tiến trình đã chết.
- `lib/update-archive.mjs`, `lib/safe-files.mjs`: đọc ZIP có giới hạn trước khi ghi; kiểm tra central/local headers, CRC, số entry, kích thước giải nén, compression ratio, duplicate/case alias, file-directory conflict, symlink và path traversal/ADS/Windows device names. Từ chối ZIP64/encryption; không gọi shell để extract artifact.
- Chặn junction/symlink ở target và ancestor. Chỉ cho phép technical paths trong installation; chặn config, secrets, trust store, profile và private key. Public CA bundle của pip được cho phép riêng, có kiểm tra private-key marker.
- Download có giới hạn theo signed size, không theo redirect. PC kiểm tra lại approval/rollout/revoke sau download trước activation. Tách application version khỏi Skill Pack version; skills-only release không bị bỏ qua vì app version bằng nhau.
- Update Python chụp cả venv/embed, kiểm tra inventory và SHA-256 wheel, chỉ provision offline, rồi chạy Doctor. Agent restart qua supervisor sau commit để nạp code mới.

### Skill Manifest và integrity — P1

- `runtime/skill-manifest.mjs`: kiểm tra đầy đủ 10 pack, file inventory, hash từng file, content hash, manifest hash, dependency IDs, SemVer, min Codex và platform. Không bỏ qua file thừa trong Skill. Thiếu `SKILL.md` trả lỗi validation thay vì crash.
- Admin có thể build bản mới bằng `build <packRoot> --pack-version=1.0.1 --skill-version=excel=1.0.1`; thay nội dung phải tăng cả skill version và pack version.
- `runtime/skill-installer.mjs`: mỗi target có ownership record và backup riêng. Thư mục đang tồn tại chỉ được thay khi có marker LinSuMi hoặc ledger chứng minh đúng target. Ledger tổng hợp cũ không đủ để nhận quyền sở hữu khi marker thiếu; tránh suy ownership từ target khác.
- Skill thuộc quản lý được repair nếu thiếu/corrupt. Thư mục user-owned không có marker, có marker khác, hoặc không đủ bằng chứng ownership đều được giữ nguyên; không có thao tác lấy quyền sở hữu tự động.
- Provision dùng cùng maintenance gate với runner/update, có staging, journal, rollback và recovery riêng; ledger cũng được khôi phục khi thất bại.

### Doctor, health và API — P1

- `runtime/paths.mjs`, `capability-doctor.mjs`, `python-env.mjs`, `spikes/lib/codex-runtime.mjs`, `client/pc-agent.mjs`, `extensions/hybrid/v4-pc-agent.mjs`, `packaging/setup-v4.ps1`: thống nhất installRoot/dataRoot/workspace/Codex home. Không dùng Codex home cá nhân từ biến `CODEX_HOME` chung. Runner store và PC delivery dùng cùng data directory.
- Doctor tải manifest, kiểm tra Python/library version, smoke test, Skill integrity và authenticated MCP discovery của đúng installation. Required check `NOT_TESTED` không được xem là healthy. Phân biệt `healthy`, `degraded`, `failed`, `unknown`; API tính thêm `offline` khi báo cáo quá hạn.
- `client/health-report.mjs`, `cloud-monitor/src/release-api.mjs`: giữ `doctorOk: null` dưới dạng SQL NULL; không biến thành lỗi hoặc success. Không suy integrity OK chỉ vì có ledger. Bỏ bind thừa ở INSERT health.
- Sửa route `/api/admin/pcs`; thêm chi tiết PC/health/update history chỉ cho Admin. Dashboard User chỉ có trạng thái đơn giản; Admin có chi tiết version, lỗi và integrity. Chặn lấy username dành cho Admin qua Setup.
- Health và update check mới ký thêm payload hash. Proof v1 vẫn được hỗ trợ để PC V4 cũ lấy bản hardened; proof mới không thể bỏ/sửa hash mà còn hợp lệ. Session phải khớp owner/device hiện tại; phiên chủ cũ không còn hợp lệ.
- Release ID bất biến; không republish/unpause/rollout release revoked. Publish, pause, rollout và revoke đều cần Admin key; thiết bị cần proof/session. User chỉ đọc trạng thái PC của mình.
- Stager V4 riêng không ghi vào `packaging/stage` của V2. Acceptance offline chỉ xác nhận local readiness và báo `unknown` cho MCP chưa chạy; updater production vẫn bắt buộc Doctor healthy.

## Kiểm thử thực tế

Các P0 xác nhận tại HEAD đầu đã có bản sửa và regression tương ứng. Gate phát hành tổng thể vẫn HOLD do các FAIL nền và các phép thử chưa thực hiện bên dưới.

- PASS: 22 regression hardening mới — 17/17 trong `extensions/ai-runner-v4/tests/phase7-hardening.test.mjs`, 5/5 trong `cloud-monitor/test/phase7-hardening.test.mjs`; `npm test` của runner cũng PASS.
- PASS: Cloud Monitor `npm test` — 41/41.
- PASS: MCP Local `npm test` — 27 PASS, 1 SKIP (Linux-only); `npm run typecheck` PASS.
- PASS: validate master manifest của 10 Skill Packs; Worker staging build dry-run; `git diff --check`.
- PASS: Windows ZIP acceptance của bản cuối; master manifest, bundled Codex CLI 0.164.0, Setup offline, local libraries/Skills/Doctor, supervisor single instance/restart và uninstall độc lập. Tổng health vẫn `unknown` nếu chưa có gateway; không nhận healthy giả.
- ZIP: `packaging/dist/LinSuMi-V4-Phase7-Windows-x64.zip`; SHA-256 `9977e8694fe6004001442a23da242574a99729d0ddecb7af6d2a9c7bd2b3e8b6`.
- PASS: installed updater integration từ đúng ZIP trên với Python/Doctor thật — patch commit, corrupted wheel tự rollback, runtime refresh offline, Doctor healthy và health-failure rollback (file cũ phục hồi, file mới bị xóa). MCP endpoint là fixture HTTP cục bộ; không gọi Cloudflare hoặc model thật. Installation: `C:\Users\Anonymous\AppData\Local\Temp\LinSuMi-V4-Phase7-Acceptance\669eab1bd37049918ec451b092f4dee9`. Receipts: `logs/phase7-windows-package-final.log`, `logs/phase7-windows-update-final.log`.
- Full Node regression: **182 tests, 174 PASS, 4 FAIL nền, 4 SKIP**. Các FAIL đã tái hiện trên HEAD gốc, chi tiết dưới đây. Không sửa test để che FAIL. Script `codex-python-env.test.mjs` trong source checkout tự báo skipped vì thiếu bundle ở checkout; Python thực được kiểm tra trong bản package đã cài.
- Desktop Python: 3 test chạy được; 8 module import bị chặn do thiếu `psutil`, `win32con`, `fastmcp`, `windows_mcp`. Đây không phải PASS; không cài/chỉnh runtime V2 để vượt blocker này.

### Những FAIL nền được xác nhận

Chạy lại từ snapshot `git archive d303d484...` tái hiện cùng lỗi:

1. `extensions/dashboard/test/dashboard.integration.test.mjs`: expected 200, actual 403.
2. Cùng file: missing OAuth passphrase expected 404, actual 403.
3. `installer/test/desktop-provider.test.mjs`: `installer/desktop.mjs` không export `desktopRuntimeConfig`.
4. `installer/test/operations.test.mjs`: `spawnSync npm ENOENT` trên Windows.

Các file implementation/test nền này không bị sửa trong hardening. Log local trong `logs/phase7-baseline-failures.log`, `logs/phase7-baseline-operations.log`, `logs/phase7-regression-final.log` và `logs/phase7-python-regression.log` (gitignored).

### Lệnh tái lập

```powershell
npm --prefix extensions/ai-runner-v4 test
npm --prefix cloud-monitor test
npm --prefix mcp-local test
npm --prefix mcp-local run typecheck
node extensions/ai-runner-v4/runtime/skill-manifest.mjs validate

$files=@(rg --files cloud-monitor/test cloudflare-provisioner/test extensions/ai-runner-v4/tests extensions/ai-runner-v4/runtime/tests extensions/provision/test extensions/dashboard/test mcp-gateway/test mcp-aggregator/test installer/test -g '*.test.mjs')
$files+='mcp-aggregator/cdp-consent-approval.test.mjs'
node --test --test-concurrency=4 @files

python -m unittest discover -s desktop-mcp -p 'test*.py'
node packaging/stage-v4.mjs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File packaging/test-v4.ps1 -UseTempDirectory -Package <ZIP>
node packaging/test-v4-update.mjs <extracted-acceptance-root>
```

## BLOCKED / NOT_TESTED và rủi ro còn lại

- NOT_TESTED: deploy và E2E HTTP/browser trên Cloudflare staging với code mới. Staging config và OAuth CLI có sẵn, dry-run build PASS; chưa deploy khi regression tổng thể còn FAIL. Không tạo Worker/D1/DO mới.
- NOT_TESTED: Windows reboot vật lý/power loss, full base setup/service installation và Windows login ngoài mock acceptance. Kill thật giữa activation và recovery từ tiến trình mới đã có regression riêng; không gọi đó là reboot test.
- NOT_TESTED: paid Codex turn/model chọn Skill. Các test dùng MockCodex hoặc chạy Python/Doctor trực tiếp; không có API phí.
- BLOCKED đối với phát hành stable: Admin chưa provision production public key riêng. Trust store mặc định chỉ có khóa staging; stable fail closed. Không chuyển khóa fixture sang stable để vượt blocker.
- Proof v1 chỉ ràng buộc identity/operation/session và tiếp tục được hỗ trợ cho migration; client mới ràng buộc cả payload. Việc bỏ v1 cần một đợt rollout riêng sau khi PC đã nâng cấp.
- Update container schema 1 dùng signed release manifest + `patch-manifest.json` cho cả full/patch/skills/runtime/security. ZIP64, archive quá 1 GiB, file quá 512 MiB, tổng expanded quá 2 GiB, hơn 50.000 entries và compression ratio vượt giới hạn bị từ chối. Đây là giới hạn có chủ đích, không phải báo thành công giả.
- File hệ thống đang bị Windows khóa hoặc backup hỏng khiến recovery fail closed/`needs_attention`; job mới bị chặn nếu transaction chưa phục hồi xong. Vẫn cần kiểm tra thực tế trên PC staging có phần mềm/antivirus sử dụng runtime.
- Mỗi transaction giữ backup phục vụ recovery; cần theo dõi dung lượng đĩa khi rollout lớn. Không tự xóa backup của installation đang có lỗi.
- Các thư mục nghiệm thu/debug đã tạo được giữ ngoài Git; lượt cuối dùng thư mục tạm trên ổ C vì ổ D còn ít dung lượng. Gói ZIP và sidecar cũng nằm ngoài Git.

## Readiness và bước tiếp theo duy nhất

Hardening cục bộ và build Worker đủ để chuẩn bị staging E2E cô lập; chưa có bằng chứng remote E2E hay production readiness. Gate toàn bộ regression vẫn đỏ do 4 lỗi nền và desktop Python thiếu dependency.

Bước tiếp theo: xử lý 4 FAIL nền đã xác nhận trước khi mở gate chạy Cloudflare staging E2E.
