# LinSuMi V4 — Cloudflare staging E2E

Ngày: 2026-10-28, Windows x64. Branch: `v4`. Baseline: `69d199802234d3c44143c57201b4b592aa91bc95`.

## Kết quả và phạm vi

**PASS phần Monitor ↔ Windows PC ↔ MockCodex ↔ MCP thật:** 14/14 scenarios. **PASS Dashboard/protocol HTTPS:** 10/10 checks. Regression: **251 PASS, 0 FAIL, 5 SKIP**.

**Chưa đánh dấu FULL Setup/Provisioning E2E PASS.** Tài khoản hiện có Monitor staging và registry staging, nhưng chưa có Provisioner staging riêng. Người dùng đã xác nhận điều này. Tạo Cloudflare Tunnel/DNS từ clean base Setup là `NOT_TESTED`; không dùng Provisioner production để thay thế. **Production: NO-GO** cho đến khi có nghiệm thu provisioning staging và production signing key riêng.

Worker/D1 và đường truyền công việc/cập nhật trong báo cáo này là Cloudflare thực qua HTTPS, không phải Worker mock cục bộ. MockCodex thay phần suy luận model; file, terminal, Python Libraries, Skills và Capability Doctor chạy thật trên installation test.

## Staging và Windows installation

- URL: <https://linsumi-cloud-monitor-staging.duongvu291088.workers.dev>.
- Worker: `linsumi-cloud-monitor-staging`; deployment đã kiểm thử: `88d1ed0b-903d-4ac0-a7d3-0677355e281c`.
- D1 Monitor: `linsumi-monitor-staging-db`, `04a35c15-4d76-4f1b-bf21-152a57b8dd2a`.
- D1 attestation registry: `linsumi-monitor-staging-device-registry`, `10e55a47-2709-402a-b301-2a4792adefe6`.
- Đã áp dụng `migration-release-health.sql`, bổ sung các cột stabilization còn thiếu (`resume_requested`, `source_seq`, `used_at`) và unique index cho event source sequence.
- Đã bổ sung staging secrets `MONITOR_RELEASE_ADMIN_KEY` và `MONITOR_ADMIN_USERNAMES`; giữ nguyên vault key hiện có. Giá trị không được ghi vào source/report. Control profile lưu DPAPI, ACL giới hạn current user/SYSTEM, ngoài Git.
- Không tạo Worker, D1, zone, tunnel hoặc DO namespace mới; dùng tài nguyên staging hiện có. Không bật dịch vụ trả phí mới. Không gọi OpenAI/Codex API có phí.
- ZIP: `packaging/dist/LinSuMi-V4-Staging-E2E-Windows-x64.zip`.
- SHA-256: `1e2c48f1b547e8accb235920816a8442b84e0c47be901e8cee4a06fe03b448c3`.
- Installation test: `C:\Users\Anonymous\AppData\Local\Temp\LinSuMi-V4-Phase7-Acceptance\727f3081c5b448478e0b67b9a2aca06e`.
- Package acceptance chạy trong thư mục mới với `-SkipBaseSetup -Mock -UpdateChannel staging`: Python/wheels offline, Skills, CLI, supervisor và uninstall checks PASS. Full base Setup/service/provisioning không nằm trong phép thử này.
- Nhánh `SkipBaseSetup` dùng Node hệ thống `26.5.0`; không coi đây là nghiệm thu bootstrap Node trên máy hoàn toàn sạch. Python và Codex SDK/CLI dùng bản của installation/package.
- Sau acceptance, chạy Gateway/aggregator/MCP Local thật từ installation đó, core mode, cổng riêng `20000`, không bật Gateway/aggregator test mode. Gateway xác nhận 38 tools; Doctor trả `healthy`. SDK bundled kiểm tra version `0.164.0`.
- Một Windows PC thực và một logical identity phụ cho isolation/status fixtures; không coi identity phụ là PC vật lý thứ hai.
- Admin seed public-key attestation vào registry staging riêng, rồi client thực hiện signed enrollment/challenge với Monitor thật. `mcpUrl` của fixture không phải bằng chứng tunnel/DNS đã hoạt động. Local MCP đi qua Gateway loopback thật.

## 14 scenarios Monitor ↔ PC — PASS

1. HTTPS Worker/D1 hoạt động; tạo credentials bằng browser Dashboard; login user/Admin; PC thuộc đúng user. Chạy lại signed Monitor setup không tạo PC trùng.
2. Gateway/MCP, Skills, Libraries và Doctor của đúng installation hoạt động; bundled SDK đúng version. Báo cáo Doctor chưa biết giữ `null`/`unknown`.
3. User nhập prompt trên Dashboard; Worker tạo job; packaged PC Agent nhận job; MockCodex gọi MCP file preview/execute/read/list và terminal preview/execute. Terminal import `openpyxl`, `pandas`, `docx` bằng Python của installation. File marker nằm trong workspace riêng của job. Result và tool events hiển thị trên Dashboard, còn sau reload.
4. User khác không đọc được job/status PC; user không vào Admin API; Admin đọc PC details. Manifest signature không hợp lệ bị từ chối.
5. Admin publish patch `4.0.1`; PC tải ZIP từ Worker ASSETS qua HTTPS, kiểm signature/SHA-256, activate, Doctor, commit, supervisor restart với agent PID mới, health về `ready` trên cloud.
6. Skills-only release giữ app `4.0.1`, nâng pack `1.0.1`; nội dung Skill ở Codex home thay đổi đúng, Agent restart.
7. Runtime release `4.0.2` thay bundled wheel, refresh runtime offline, backup bền vững, Doctor thật PASS, Agent restart. Cloud quan sát được `updating`.
8. Security release làm required library capability fail: Doctor từ chối commit; rollback khôi phục hash library manifest/version `4.0.2`, xóa file mới của release.
9. Kill Agent thật giữa activation/health check: supervisor tạo process mới; recovery hoàn tất trước reconnect/claim; trạng thái `INTERRUPTED_UPDATE_RECOVERED`, hash Doctor/version cũ được phục hồi, file mới bị xóa.
10. Cancel job đang chạy, heartbeat/events, failed turn, approval/resume và reconnect: trạng thái cloud đúng; resume hoàn thành trên cùng thread ID.
11. Pilot `4.0.4` chỉ dành identity phụ không che release `4.0.3` hợp lệ cho PC chính. Pause/unpause/revoke có hiệu lực. Probe update trong lúc job giữ maintenance lock bị `MAINTENANCE_BUSY`, version không đổi; sau job, Agent cập nhật và restart.
12. Manifest signed nhưng SHA artifact sai bị từ chối trước activation, không tạo payload file, version giữ `4.0.3`, cloud hiện `error`. Pause release lỗi; full-type release hợp lệ `4.0.4` phục hồi trạng thái và restart. Payload full-type là acceptance fixture nhỏ, không phải thay toàn bộ installer ZIP.
13. Hash user notes và foreign/unmanaged Skill không đổi. Admin browser mở được version `4.0.4`, Doctor/integrity và health/update history thật; user không có quyền Admin.
14. Dừng các process test, làm hết TTL của report fixture trong D1, API trả offline và browser reload thành công; không nhận offline là healthy. Render label offline được assert riêng trong UI checks bên dưới. Đây là TTL test có điều khiển, không phải chờ thực tế 5 phút hay reboot Windows.

Các release fixture được giới hạn theo logical PC ID test. Application version cuối `4.0.4`; Skill Pack `1.0.1`. Các process Gateway, MCP, supervisor/Agent, screen-agent và browser của nghiệm thu đã dừng; không bắt đầu xem/chụp màn hình cá nhân.

## Dashboard/protocol HTTPS — 10/10 PASS

- Session riêng của identity phụ bị làm hết hạn trong staging D1: request thật nhận invalid session, client lấy session/proof mới và retry thành công.
- Có job thực đang queued cho PC chính: identity khác không claim được và proof khác PC bị từ chối; owner PC claim được. Fixture được cancel/finalize sau phép thử.
- Browser render đúng sáu trạng thái: `unknown`, `updating`, `error`, `degraded`, `ready`, `offline`.
- User chỉ có một PC của mình và trạng thái đơn giản; không có Admin details.
- Admin browser render history/version/Doctor/integrity của PC chính và kiểm không chứa các secret fixture/private key.

Sáu trạng thái UI được cấp bằng **signed status fixtures trên logical identity phụ**; đây không phải sáu phép Doctor trên PC vật lý. Readiness, update error và update progress của PC chính đã được kiểm thật trong 14 scenarios bên trên. Admin history dùng dữ liệu thật của PC chính.

## Root causes đã sửa

- Hai Dashboard FAIL nền xuất phát từ fixture dùng cổng cố định, thiếu assets thật và kiểm URL theo HTML cũ. Fixture dùng cổng riêng, assets thật và `/api/config`; giữ toàn bộ assertion Host/Origin/CSRF/CSP và secret protection, không hạ expected status để che lỗi.
- Export `desktopRuntimeConfig` được phục hồi và dùng chung với installer để tránh lệch launch config.
- Windows không spawn trực tiếp được `npm`/`.cmd` với `shell:false`: resolver chạy `npm-cli.js` bằng Node, giữ argv riêng, không bật shell. Operations test dùng chính resolver này.
- Bỏ `queued` khỏi điều kiện job đang hoạt động; `starting`/`running` vẫn chặn update và maintenance lock tiếp tục bảo vệ giữa các process.
- Release selection kiểm từng candidate theo semver, pack, minimum version, rollout/paused/pinned hold và signature. Release pilot/paused/unsupported mới hơn không che release cũ hợp lệ; bỏ giới hạn 100 candidate gây starvation.
- Cloud trước đây chỉ thấy trạng thái sau update, khó hiển thị tiến trình thật. Updater phát health sau mỗi state; intermediate phases giữ Doctor chưa biết, chỉ dùng summary đã xác minh khi completed. Lỗi gửi health không làm rollback local commit. Cloud nhận đủ phase `available`/`verified`/`health_check`; cùng timestamp chọn report mới theo `rowid`.
- Portable package thiếu dependencies chạy MCP thật: stage thêm dependency tree của MCP Local/aggregator, kiểm inventory khi package acceptance.
- Thêm MockCodex smoke mode tường minh cho file/terminal/library qua MCP thật và provision Skills dưới maintenance lock; production Codex không dùng executor này.

Lỗi harness đã tự sửa và retest:

- Windows PowerShell con thừa kế `PSModulePath` của PowerShell 7 nên thiếu `Get-FileHash`: bỏ biến thừa kế cho subprocess Windows PowerShell.
- OAuth Wrangler hết hạn trong setup dài: để Wrangler tự refresh trước khi retry CF control API, không log token.
- Cổng ephemeral Windows nằm ngoài installation range: dùng allocator kiểm range thật của Gateway, giữ validation production.
- Race resume: failure-injecting Agent claim generation mới ngay trước khi bị stop; Worker giữ `needs_review` sau lease expiry là hành vi an toàn. Harness dừng injector trước khi approve/requeue; retest resume cùng thread PASS. Không sửa sản phẩm để tự replay execution chưa biết.
- Run được tiếp tục bằng `--resume`, giữ bằng chứng các scenario trước đã PASS và chạy lại phần lỗi; không chuyển một FAIL thành PASS chỉ bằng chỉnh receipt/assertion.

## Regression và bằng chứng

- Full Node: **186 tests — 182 PASS, 0 FAIL, 4 SKIP**; chạy lại toàn bộ sau sửa. Bao gồm Cloud Monitor, provisioner, runner/runtime, installer, Dashboard, Gateway và aggregator.
- MCP Local TypeScript: **28 tests — 27 PASS, 0 FAIL, 1 SKIP**; `tsc --noEmit` PASS.
- Desktop Python: **42 PASS, 0 FAIL**. Tests cần private DEV hooks của Windows-MCP. PyPI `0.8.5` đơn lẻ thiếu hooks này và lần đầu lỗi import; đã dùng bản sao dependency có hooks hiện có trong thư mục temp riêng với các dependency PyPI trong uv isolated environment, `-B`/`PYTHONDONTWRITEBYTECODE`, telemetry off. Chỉ đọc để copy vendor từ installation hiện có; không sửa hoặc chạy runtime/service V2. Đây là unit regression có mocks, không phải native GUI E2E. Không sửa assertions để vượt dependency failure.
- Tổng regression: **251 PASS, 0 FAIL, 5 SKIP**. Các skip phụ thuộc platform/source-checkout; Python/SDK/Doctor trong package được kiểm thật riêng.
- Committed receipts: [14 scenarios](evidence/staging-full-e2e-2026-10-28.json), [10 browser/protocol checks](evidence/staging-dashboard-e2e-2026-10-28.json).
- Local logs đã giới hạn nội dung/redact: `logs/staging-deploy.log`, `logs/staging-windows-package.log`, `logs/staging-server.log`, `logs/staging-full-e2e.json`, `logs/staging-dashboard-e2e.json`, `logs/staging-full-regression-final.log`, `logs/staging-mcp-local-tests.log`, `logs/staging-desktop-python-with-dev-hooks.log`. Logs/private control/package ZIP không commit.

Entry points nghiệm thu: `cloud-monitor/test/staging-control.mjs` (`prepare`, `deploy`, `inspect`), `staging-full-e2e.mjs` (`prepare`, `run`, `run --resume`), `staging-dashboard-e2e.mjs`. Scripts khóa branch `v4`, Worker/D1 staging và Windows installation test. `--resume` chỉ dùng với cùng control profile/receipt; run mới cần một clean test profile/installation, không reapply release versions cũ lên installation đã nâng cấp.

## Blockers và NOT_TESTED

- **BLOCKED / NOT_TESTED:** chưa có Provisioner staging độc lập và cấu hình/credentials tunnel/DNS staging. Chưa nghiệm thu clean Setup tạo tunnel/DNS/public MCP endpoint. Không suy PASS từ Admin-attested registry hoặc local Gateway.
- **Production NO-GO:** trust store hiện chỉ có staging test key; stable phải được Admin provision production public key riêng. Không đưa fixture key vào stable. Production không được deploy/migrate trong nhiệm vụ này.
- **NOT_TESTED:** full base Setup và cài Windows service/scheduled task trên PC sạch riêng; physical reboot/power loss; tương tác native desktop/Office/Excel qua GUI. Agent restart và process kill/recovery đã kiểm thật.
- **NOT_TESTED theo chủ đích:** paid model turn/khả năng model tự chọn Skill. MockCodex được dùng đúng yêu cầu không chi phí OpenAI.
- Test PC cuối được stop/offline sau nghiệm thu. D1 giữ các bản ghi test và release/history phục vụ audit, chỉ thuộc staging. Không thay đổi `main`, production Worker/D1, các file/cấu hình/runtime/service trong `D:\mcp`, hoặc V2 đang chạy. Thư mục untracked có trước `cloud-monitor/test/_patchtmp/` được giữ nguyên.

Phần Monitor/Agent/update đã có bằng chứng staging thực và regression xanh. Cần Provisioner staging riêng và signing key production trước khi xét chuyển production; báo cáo này không tuyên bố nghiệm thu FULL clean Setup hoàn tất.
