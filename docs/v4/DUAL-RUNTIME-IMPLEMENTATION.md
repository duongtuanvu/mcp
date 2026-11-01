# LinSuMi V4 — Codex + Claude Agent SDK implementation report

Ngày kiểm tra: 01/11/2026. Đây là báo cáo source và kiểm thử offline/mock, **không phải chứng nhận Production Ready**.

## 1. Source và phạm vi audit

- Repository: `duongtuanvu/mcp`, working branch `v4`.
- HEAD gốc đã xác minh: `41aec7e868902686f42e26ee271c6c68606f19d5`.
- `v4-backup` ghi nhận trước khi làm: `7f7a3177dfa940d28d5be4b830ee3f595abe0f14`; không có thao tác ghi lên nhánh này.
- Source GitHub được dựng thành checkout riêng; hash của cả 481 file và Git tree gốc đã được kiểm tra. Working tree checkout này sạch trước khi sửa.
- Remote PC trả lỗi MCP 429: chưa xác minh được working tree tại `D:\Projects\mcp`. Không sửa file, service, profile hay credentials trên PC.
- Không đổi D1 schema, public endpoint, WebSocket frame contract, login, Service name, AppId, install directory, device identity, UAC hay uninstall implementation.
- Danh sách file: [DUAL-RUNTIME-FILES.md](DUAL-RUNTIME-FILES.md).

## 2. Dependency graph trước và sau

Trước:

```mermaid
flowchart TD
  P["lib/codex-provider.mjs"] --> R["spikes/lib/codex-runtime.mjs"]
  R --> A["spikes/lib/paths.mjs"]
  R --> B["spikes/lib/gateway.mjs"]
  R --> C["spikes/lib/tool-profiles.mjs"]
  R --> D["spikes/lib/mcp-tool-filter-proxy.mjs"]
  D --> E["lib/mcp-tool-filter-proxy.mjs"]
```

Sau:

```mermaid
flowchart TD
  J["LocalJobRunner"] --> PR["ProviderRouter"]
  PR --> CP["CodexProvider"]
  PR --> AP["ClaudeProvider"]
  CP --> CR["lib/codex-runtime.mjs"]
  CR --> CS["Codex SDK"]
  AP --> AS["Claude Agent SDK query()"]
  CR --> H["lib/runtime-paths, gateway, tool-profiles, MCP proxy"]
  CS --> G["Existing LinSuMi MCP Gateway"]
  AS --> G
  G --> T["Existing Browser / Desktop / Tools"]
```

Production không import `spikes/`. Các PoC/test còn giá trị được giữ; imports của chúng trỏ về implementation production dùng chung. `spikes/lib/paths.mjs` chỉ còn vị trí report PoC và re-export paths production. `gateway-resolver.mjs` giữ default-root contract của runner nhưng dùng chung port/token implementation với `lib/gateway.mjs`.

Runtime architecture vẫn là Chat → Worker → WebSocket Gateway → signed PC Agent → Provider Router → SDK được chọn → LinSuMi Gateway. Không thêm agent orchestration framework hay Browser/Desktop implementation thứ hai.

## 3. SDK và binary

| Thành phần | Phiên bản pin |
|---|---|
| `@openai/codex-sdk` | `0.164.0` |
| `@openai/codex` | `0.164.0` |
| Windows Codex native package | `0.164.0-win32-x64` |
| `@anthropic-ai/claude-agent-sdk` | `0.3.316` |
| Claude Windows x64 native package | `0.3.316` |
| Claude CLI version theo metadata SDK | `2.1.316` |

Claude Agent SDK công bố Node `>=18.14.0`; runner giữ Node requirement hiện hành, và PC WebSocket hiện hành cần Node 22+. Môi trường test này dùng Node `24.22.1`. CI được bổ sung kiểm tra static trên Windows x64/Node 22; kết quả local không được coi là kết quả CI Windows.

Đã đối chiếu tài liệu chính thức và `sdk.d.ts` của package được pin: `query`, `abortController`, `resume`, `includePartialMessages`, `mcpServers`, `mcpServerStatus`, `close`, permissions và semantics usage. Không import `@anthropic-ai/sdk` để chạy Messages API. Package này có thể xuất hiện như peer dependency của official Agent SDK; production gọi duy nhất Agent SDK `query()`.

## 4. Routing và model snapshot

| Provider trong D1 | Runtime |
|---|---|
| `openai` | Codex SDK |
| `anthropic` | Claude Agent SDK |
| `google` | `provider_runtime_unavailable`; chưa tích hợp Gemini |

Worker chỉ nhận provider/model đang active trong DB. User selection ưu tiên hơn Admin default; user chưa chọn dùng default. Trường provider/model tự gửi trong POST tạo Job không thay thế server selection.

`ai_provider` / `ai_model` tiếp tục được lưu trong Job và gửi qua payload hiện có. PC kiểm tra snapshot, lưu trước ACK WebSocket và từ chối thay đổi provider/model của Job đã có snapshot. Legacy queued record chưa từng chạy và chưa có model được điền snapshot đúng một lần từ signed Cloud response. Không fallback từ Claude sang Codex.

## 5. Authentication

- OpenAI giữ nguyên env/local auth + DPAPI flow hiện có.
- Anthropic lấy `ANTHROPIC_API_KEY` trong môi trường của tiến trình PC Agent. Không lấy model-sync key trên Cloudflare, không đưa runtime key vào browser hoặc Job payload.
- Key thiếu trả `ANTHROPIC_API_KEY_MISSING` trước khi thực thi SDK. Thiếu Claude key không chặn khởi tạo/hoạt động Codex.
- Claude subprocess có config directory riêng và environment được giới hạn; không dùng personal OAuth/login, OpenAI key hay third-party provider flags để thay thế API auth.
- Không dump SDK options, environment, stderr hoặc raw SDK errors. Adapter trả error code đã phân loại; events, final response và tool traces che runtime credentials cụ thể.
- Sau cài đặt, người dùng cấu hình key trên PC và khởi động lại tiến trình Agent để nhận env mới. Không yêu cầu npm install, CLI login hay cài Claude CLI riêng trên máy người dùng.

## 6. Sessions, resume, cancellation

Codex giữ nguyên SDK options, auth, `startThread` / `resumeThread`, token journal recovery và lifecycle. Adapter chỉ bổ sung interface resume nhỏ để runner chọn provider.

Claude lấy session ID thật từ SDK init. Transcript nằm dưới `runtime/claude-home/projects/`; metadata ownership nằm dưới `runtime/claude-home/linsumi-sessions/`. Metadata không chứa key, token hay prompt.

Metadata bind provider, model, absolute workspace, usage baseline và trạng thái unsafe. Resume kiểm tra binding và transcript tồn tại. Metadata được đánh dấu unsafe trước dispatch; crash hoặc mất tool result không tự được coi là an toàn. Session mismatch, transcript mất hoặc execution không rõ trả lỗi; không tạo session thay thế rồi gửi lại prompt gốc.

Worker chỉ tạo continuation khi latest completed Job khớp provider, model và thread của conversation. Đổi provider/model mở SDK session mới; toàn bộ Chat history vẫn ở D1. Local runner cũng từ chối ownership mismatch đã biết. Legacy Codex session chưa có local ownership record vẫn dùng continuation được Worker xác nhận, bảo toàn compatibility.

Resume Job dùng flow approval hiện có, snapshot của chính Job và continuation instruction “do not repeat completed side effects”. Thay user selection sau thất bại không đổi runtime/model khi resume Job đó. PC mất local resume state trả `RESUME_LOCAL_STATE_MISSING`.

Cancel abort controller của SDK và đóng query; cleanup chạy cả khi thành công, lỗi, callback lỗi và bị hủy. `--mock` không thể gọi Claude live: muốn chạy Claude trong mock mode phải inject SDK test; nếu không trả `CLAUDE_MOCK_SDK_REQUIRED`.

## 7. MCP và Browser/Desktop

- Dùng HTTP MCP transport tới Gateway loopback hiện có; Bearer chỉ cấp từ PC vào SDK, không ghi log.
- ON: đăng ký `linsumi_local`, giữ discovery toàn bộ Gateway tools; kiểm tra SDK báo server connected.
- OFF: `mcpServers` rỗng, không đăng ký LinSuMi remote tools. `strictMcpConfig` ngăn server cấu hình ngoài luồng này xuất hiện lại.
- Shared execution prompt giữ nguyên chính sách personal Chrome/Edge profile, verified CDP consent và giới hạn browser retries.
- Claude tool_use/tool_result được adapter chuyển thành semantic events của LinSuMi. Chỉ internal MCP result shape được dùng chung cho CDP guards/tracing; không giả thread/turn events của Codex.
- Claude native tools được phân biệt trong trace. Dùng SDK `default` permissions, không `bypassPermissions`, không `allowDangerouslySkipPermissions`.
- Gateway tools giữ cơ chế preview/execute và observation hiện hành. Native operations cần host approval bị deny và trả `CLAUDE_PERMISSION_REQUIRED`; chưa thêm Cloud UI/protocol cho native approval. Đây là limitation có chủ đích để không mở rộng quyền; user có thể thực hiện PC actions qua Gateway hiện có.
- Windows native SDK dùng hỗ trợ PowerShell của CLI được pin; không thêm yêu cầu cài Git Bash thủ công. Điều này chưa được chạy thực tế trên Windows trong nhiệm vụ này.

## 8. Events, Workflow, logs và usage

Workflow snapshot/policy vẫn do Worker tạo; nguyên execution prompt được chuyển vào provider. Browser policy, STOP-on-error/unverifiable guidance, job status, ordered durable events, tool logging và kết quả Chat dùng contract hiện có.

Anthropic input được chuẩn hóa thành tổng input đã báo: input mới + cache read + cache creation. `cached_input_tokens` là phần cache read. Cache creation được giữ thêm trong event `usage.detail`; không mở rộng cấu trúc usage summary ba trường hiện có.

Ở SDK `0.3.316`, `modelUsage` có thể gồm lifetime của resumed session. Adapter lưu baseline và lấy delta; không cộng lại lịch sử cũ cho mỗi Job. Khi baseline không đủ, chỉ dùng per-turn usage thật; khi bị hủy có thể giữ main-assistant usage thật đã nhận. Phần usage SDK không cung cấp không được bịa ra. Estimated cost tiếp tục `null`; không invent bảng giá.

## 9. Installer và packaging

| Trước | Sau |
|---|---|
| V4 setup → `extensions/setup-v2.ps1` | V4 setup → `extensions/setup/install-common.ps1` |
| V2 setup chứa toàn bộ implementation | V2 setup là compatibility entrypoint gọi shared implementation |
| Production cần các module `spikes/lib/` | Production dùng `lib/`; PoC không nằm trong release |
| Bundle riêng các folder Codex | Bundle toàn bộ Windows lock-backed dependency closure của hai SDK |

Shared setup là di chuyển nguyên flow cũ; chỉ điều chỉnh cách tính root do đổi thư mục. Static test so sánh toàn bộ với source gốc, đồng thời xác nhận Service/AppId/GUI startup/uninstall source không đổi.

`build-v4.ps1` resolve npm dependencies ở build time, include optional Windows native packages và kiểm tra offline. `stage-v4.mjs` dùng manifest pin, kiểm tra dependencies/peers/chunks, native PE headers và relative import graph. Setup cũng validate runtime files mà không login/gọi model. `test-v4.ps1` được cập nhật manifest nhưng không chạy trong nhiệm vụ này.

Đã tạo Windows-target dependency fixture thực bằng npm `--os=win32 --cpu=x64 --ignore-scripts`, stage SDK closure và xác minh cả hai binary `MZ` + version metadata. Không thực thi binary. Chưa tạo toàn bộ bundle Python/EXE hoặc chạy fresh install/update/uninstall trên Windows. Existing updater không cho ghi `runtime/claude-home`, nên session data không nằm trong payload thay code/runtime.

## 10. Kết quả kiểm thử

Xem [DUAL-RUNTIME-TEST-RESULTS.md](DUAL-RUNTIME-TEST-RESULTS.md) để biết lệnh, counts và danh sách baseline failures.

- Claude adapter/routing unit: **14/14 PASS**.
- Codex SDK options regression ON/OFF: **2/2 PASS**.
- Dual-runtime signed WebSocket mock E2E: **3/3 PASS**, gồm cả provider, ON/OFF, continuation, đổi selection, Workflow, cancel, approved resume, key missing và PC offline admission.
- Packaging static suite: **7/7 PASS**.
- Frontend unit + TypeScript + Vite build: **PASS**. Build output chỉ dùng kiểm tra; không commit generated assets/index.
- Full runner regression: **74 PASS / 2 FAIL baseline / 1 SKIP có điều kiện**.
- Full Cloud regression: **83 PASS / 13 FAIL baseline / 1 CANCELLED baseline / 1 SKIP có điều kiện**.
- Không có tên Cloud test thất bại mới khi đối chiếu với original checkout. Test log ordering có tính flaky: FAIL ở baseline, PASS trong lượt cuối.
- Syntax, source/PoC import resolution, staged source import resolution và Windows SDK dependency closure: **PASS**.

## 11. Known issues và giới hạn

1. Hai budget suites cũ vẫn FAIL; không đổi budget behavior để ép PASS.
2. Baseline Cloud có fixtures auth/credentials, health và UI cũ FAIL; WebSocket test cũ chưa hoàn tất Promise và timeout. Đã chạy đầy đủ, không skip để che lỗi.
3. Real Anthropic/OpenAI latency, model availability, API auth, billing, Windows subprocess teardown, PowerShell và MCP native interaction phải do user kiểm thử thật.
4. Claude native permission escalations chưa có UI approval forwarding; mặc định deny, không mở rộng quyền hoặc protocol.
5. Chưa bật filesystem settings/skill auto-discovery riêng của Claude. Native tools và Gateway được cấu hình tường minh; Workflow prompt đã được test. Codex skills hiện có vẫn được giữ.
6. Usage khi bị gián đoạn có thể thiếu các internal/helper calls SDK chưa báo; không có số tiền ước đoán.
7. Chưa kiểm tra dirty state hoặc chạy source tại `D:\Projects\mcp` do Remote 429. Source thay đổi nằm trên GitHub `v4`, không tự cập nhật PC đang chạy.

## 12. Git và triển khai

Các thay đổi được chia commit nhỏ: Codex extraction; Claude provider; Agent routing; model snapshot; Windows packaging/shared setup; mock/regression tests; documentation. Final SHA và trạng thái publish được cung cấp trong phản hồi hoàn tất và lịch sử nhánh `v4`. Không force-push hoặc ghi `v4-backup`.

Không deploy Cloudflare, không migration D1, không provisioning PC thật, không chạy EXE hoặc can thiệp Windows Service.

## 13. User live acceptance

- **LIVE OPENAI: NOT TESTED — USER WILL TEST.**
- **LIVE ANTHROPIC: NOT TESTED — USER WILL TEST.**
- **REAL WINDOWS EXE: NOT TESTED — USER WILL TEST.**
- **REAL CLOUDFARE/PC E2E: NOT TESTED — USER WILL TEST.**

Tài liệu chính thức đã dùng: [TypeScript SDK](https://code.claude.com/docs/en/agent-sdk/typescript), [permissions](https://code.claude.com/docs/en/agent-sdk/permissions), [MCP](https://code.claude.com/docs/en/agent-sdk/mcp), [hosting](https://code.claude.com/docs/en/agent-sdk/hosting). Package metadata và declarations của đúng version được pin là cơ sở implementation cụ thể.
