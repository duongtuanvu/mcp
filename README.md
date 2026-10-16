# MCP All-in-One Multi-Client v1.4.1 — Hướng dẫn Windows & Linux

> **Phiên bản:** All-in-One v1.4.1 (Windows Aggregator startup hotfix), dựa trên MCP Local v2.4 và Multi-Client Gateway v1.3.  
> **Mục tiêu:** cài một lần; dùng chung các MCP tools với ChatGPT (OpenAI Tunnel tùy chọn), Claude Desktop, Cursor, Codex và các MCP Client hỗ trợ stdio / Streamable HTTP.  
> **Trạng thái kiểm thử:** Windows Aggregator hotfix đã được kiểm tra với MCP Local + CursorTouch trên một máy Windows thực tế, trước khi đóng gói. Bản ZIP v1.4.1 cần được kiểm tra lại sau khi cài; **chưa xác minh E2E với OpenAI Tunnel, Cloudflare/ngrok thật**. Xem mục Kiểm thử trước khi dùng rộng rãi.

> **V1.4.1 hotfix:** Aggregator khởi động MCP Local trực tiếp qua `process.execPath --import tsx src/index.ts` với `cwd=mcp-local`, thay cho `cmd.exe /c run-mcp.cmd` gây lỗi escape dấu nháy trên Windows. Giữ nguyên dữ liệu, cấu hình, và cách sử dụng MCP Gateway; không tự đổi Tunnel ID / API key. Xem `RELEASE-NOTES-v1.4.1.md`.

## 1. Tổng quan & cách hoạt động

```text
AI Client (ChatGPT | Claude | Cursor | Codex | khác)
         |                |              |
   OpenAI Tunnel      local stdio     remote HTTPS
         |                |         Cloudflare/ngrok
         +----------------+--------------+
                          |
                 MCP Gateway (127.0.0.1:31876/mcp)
                          |
                   MCP Aggregator
                    /           \
         MCP Local v2.4        CursorTouch (Windows)
    File/Folder/PostgreSQL/    Mouse/Keyboard/UI/
        Git/Terminal             Screenshots
```

- **Gateway** là một tiến trình dùng chung; các AI Client có session riêng, Desktop được khóa theo phiên để tránh nhiều AI cùng click.
- **OpenAI Tunnel** là tùy chọn, không phải gateway bắt buộc. Không có OpenAI vẫn chạy được Gateway, stdio và HTTPS.
- **CursorTouch** chỉ có trên Windows, cần một phiên desktop Windows đang mở khóa/đăng nhập.
- **Linux** hỗ trợ Local MCP, gateway, PostgreSQL, Git, file và terminal Bash/Sh; không tự cài CursorTouch Windows.
- **Thao tác nguy hiểm**: MCP Local v2.4 vẫn dùng các bước preview/xác nhận cho thao tác ghi. Bộ v1.4 **không** tự đổi sang chính sách v2.5.
- **Đặc quyền**: File/Folder và Terminal có quyền của tài khoản Windows/Linux chạy tiến trình. Quyền này có thể vượt giới hạn của các tool riêng.

## 2. Cấu trúc sau khi giải nén

```text
mcp/
  setup.cmd / setup.sh              # Cài ban đầu
  start.cmd / start.sh              # Bắt đầu Gateway + các tunnel đã cấu hình
  stop.cmd / stop.sh                # Dừng cả Gateway + tunnel
  status.cmd / status.sh            # Trạng thái
  doctor.cmd / doctor.sh            # Kiểm tra OpenAI Tunnel (nếu có)
  check-mcp.cmd / check-mcp.sh      # Kiểm tra Aggregator / tool list
  mcp.cmd / mcp.sh                  # Quản lý clients, OpenAI, HTTPS
  client-stdio.cmd / client-stdio.sh
  mcp-local/                        # MCP Local v2.4
    .env                            # GIT_WRITE_ENABLED=false
    databases.json                  # Alias -> PostgreSQL URL
  mcp-gateway/                      # MCP Streamable HTTP / shared sessions
  mcp-aggregator/                   # Phân luồng tool calls
  desktop-mcp/                      # CursorTouch (Windows)
  tunnel-client/                    # OpenAI Tunnel binary, profile, secrets
  https-tunnel/                     # Cloudflare/ngrok binary, settings, secrets
  installer/
  logs/
  runtime/
```

## 3. Chuẩn bị

**Windows:** Windows 10/11, PowerShell/CMD, mạng để cài dependencies. **Linux:** distro x64/arm64 có Bash, công cụ hệ thống. Bộ bootstrap cố gắng dùng/cài **Node.js 20+** nếu chưa có. Khi cài Desktop Windows, installer cài thêm uv, Python 3.13 và `windows-mcp` từ PyPI. Không cần cài Python thủ công nếu bước tự động thành công.

Để chuyển sang PC khác, tạo ZIP từ **mã nguồn sạch**, không nén nguyên thư mục MCP đang chạy. Gói cài không cần `runtime/`, `node_modules/`, `.uv-tools/`, `desktop-mcp/settings.json`, profile browser, database URLs, token hoặc API key của máy cũ. `setup.cmd` cài lại các dependency, gồm `playwright-core` cho remote browser và CursorTouch 0.8.5 cùng lớp vá focus cửa sổ/Excel, rồi ghi đường dẫn Python overlay theo vị trí mới. Remote browser cần Chrome hoặc Microsoft Edge trên PC đích; nếu không có Chrome, nó thử Edge. Cấu hình OpenAI Tunnel và kết nối database phải nhập lại trên PC mới.

**Quyền truy cập:** dùng Windows user không phải Administrator nếu không thật sự cần; chú ý quyền đọc/ghi PostgreSQL, file, terminal, desktop.

**Sao lưu:** trước khi nâng cấp từ v1.3 hoặc MCP cũ, sao lưu toàn bộ thư mục MCP và lưu `databases.json`, OpenAI key, `https-tunnel` token ở nơi bảo mật. Không giải nén đè trực tiếp vào bản đang hoạt động khi chưa test.

## 4. Cài đặt lần đầu

### Windows

1. Giải nén file ZIP tại `D:\mcp` (bên trong có `setup.cmd`), không dùng đường dẫn có ký tự đặc biệt khó xử lý nếu không cần.
2. Mở CMD/PowerShell tại `D:\mcp`.
3. Chạy:

```cmd
cd /d D:\mcp
setup.cmd
```

### Linux

```bash
unzip mcp-all-in-one-multiclient-v1.4.zip
cd mcp
bash setup.sh
```

### Setup hỏi gì?

- **OpenAI Runtime API key:** nhập ẩn nếu muốn ChatGPT qua OpenAI Tunnel, hoặc Enter để bỏ qua.
- **Tunnel ID:** chỉ hỏi khi bạn cung cấp OpenAI API key. Profile được đặt tự động là `local-source-db`.
- **PostgreSQL URL / alias:** nhập khi muốn thêm database; Enter để bỏ qua/kết thúc.
- **HTTPS:** mặc định không bật. Nếu chọn cấu hình, nhập provider `cloudflare`/`ngrok`, public hostname và token của nhà cung cấp. Các thông số nội bộ không cần nhập.
- **Claude/Cursor/Codex:** installer tự phát hiện cấu hình/ứng dụng sẵn có và chỉ thêm MCP `local-all-in-one`; trước khi sửa file cũ có tạo `.mcp-backup-<timestamp>`. Nếu file lỗi hoặc không thể merge thì báo, không ghi đè tùy ý.
- **Windows Desktop:** tự cài CursorTouch và phụ thuộc cần thiết trên Windows; Linux bỏ qua.

Kết quả chỉ được coi là thành công nếu `setup.cmd`/`setup.sh` kết thúc bình thường và không có `[ERROR]`.

## 5. Start / Stop / Status — **một lệnh**

| Windows (`D:\mcp`) | Linux (`mcp/`) | Chức năng |
|---|---|---|
| `start.cmd` | `./start.sh` | Gateway + OpenAI Tunnel (nếu có) + HTTPS (nếu có) |
| `stop.cmd` | `./stop.sh` | Dừng các tiến trình do installer quản lý |
| `status.cmd` | `./status.sh` | Trạng thái Gateway/OpenAI/HTTPS |
| `check-mcp.cmd` | `./check-mcp.sh` | Smoke test: MCP local/desktop tools |
| `doctor.cmd` | `./doctor.sh` | Doctor profile OpenAI (nếu có) |

Ví dụ:

```cmd
cd /d D:\mcp
start.cmd
status.cmd
stop.cmd
```

**Lưu ý:** Lệnh start không chứng minh kết nối Internet/auth đã hoạt động. Phải kiểm tra thêm tool qua ứng dụng AI và xem `logs/`.

## 6. Quản lý OpenAI Tunnel sau khi cài

**Windows** chạy ở `D:\mcp`:

```cmd
mcp.cmd config:show
mcp.cmd config:key
mcp.cmd config:tunnel
mcp.cmd config:openai
mcp.cmd config:remove-openai
```

**Linux** thay `mcp.cmd` bằng `./mcp.sh`.

| Command | Tác dụng |
|---|---|
| `config:show` | Xem profile, Tunnel ID, trạng thái key (không in key) |
| `config:key` | Nhập ẩn API key OpenAI mới, giữ Tunnel ID hiện tại |
| `config:tunnel` | Thay Tunnel ID, giữ API key hiện tại |
| `config:openai` | Nhập lại cả key & Tunnel ID |
| `config:remove-openai` | Dừng tunnel và gỡ cấu hình OpenAI; không tắt Gateway, không xóa PostgreSQL |

Profile mặc định `local-source-db` sẽ tự tạo/cập nhật qua chính lệnh `tunnel-client init`; không cần tự viết YAML. Sau thay đổi, chạy `stop.cmd`, `start.cmd` để tiến trình OpenAI dùng thông tin mới (nếu Gateway đang có client khác hoạt động, việc stop sẽ ngắt tạm các kết nối đó — nên sắp xếp lúc rảnh).

**Giới hạn:** Lệnh `config:key` hoặc `config:openai` yêu cầu tunnel-client đã được cài lúc setup. Nếu trước đây bỏ qua OpenAI hoàn toàn và chưa có binary, hãy chạy lại setup (hoặc cài binary trước).

## 7. PostgreSQL — thêm, test, gỡ kết nối

Chạy trong thư mục `mcp-local`:

```cmd
cd /d D:\mcp\mcp-local
npm run db:add vudt "postgresql://dbuser:password@127.0.0.1:5432/vudt"
npm run db:test vudt
npm run db:list
npm run db:remove vudt
```

Linux:

```bash
cd mcp/mcp-local
npm run db:add vudt 'postgresql://dbuser:password@127.0.0.1:5432/vudt'
npm run db:test vudt
npm run db:list
npm run db:remove vudt
```

- `db:add` tạo hoặc thay URL của alias, **không tạo PostgreSQL database thực**.
- `db:test` đăng nhập và chạy truy vấn thử; thất bại có thể do firewall, password, database chưa tồn tại.
- `db:remove` **chỉ xóa alias cấu hình**, không DROP database thật.
- URL nằm trong `mcp-local/databases.json`; bảo vệ file vì có thể chứa password.
- Nhập URL có mật khẩu trực tiếp trong CLI có thể bị lưu vào shell history/process command line. Khi nhạy cảm, dùng wizard setup nhập ẩn.

## 8. Kết nối AI Client qua stdio

MCP stdio phù hợp khi ứng dụng AI chạy trên **cùng máy**. Installer tìm các client đã cài và tự thêm một entry `local-all-in-one`; không xóa các MCP khác.

### Quản lý client sau khi cài

```cmd
mcp.cmd clients:list
mcp.cmd clients:install
mcp.cmd clients:install cursor
mcp.cmd clients:install claude
mcp.cmd clients:install codex
mcp.cmd clients:remove cursor
```

Trên Linux dùng `./mcp.sh ...`. `clients:install` không có tham số chỉ cấu hình client được phát hiện. Lệnh `clients:remove` gỡ đúng entry `local-all-in-one` của ứng dụng được chỉ định, **không uninstall AI Client**.

### Cursor — `mcp.json`

Windows: `%USERPROFILE%\.cursor\mcp.json`; Linux: `~/.cursor/mcp.json`.

```json
{
  "mcpServers": {
    "local-all-in-one": {
      "command": "cmd",
      "args": ["/d", "/c", "D:\\mcp\\client-stdio.cmd", "--client=cursor"]
    }
  }
}
```

### Claude Desktop — `claude_desktop_config.json`

Windows: `%APPDATA%\Claude\claude_desktop_config.json`; Linux: thông thường `~/.config/Claude/claude_desktop_config.json` (phụ thuộc bản phân phối ứng dụng).

```json
{
  "mcpServers": {
    "local-all-in-one": {
      "command": "cmd",
      "args": ["/d", "/c", "D:\\mcp\\client-stdio.cmd", "--client=claude"]
    }
  }
}
```

### Codex CLI — `config.toml`

Windows: `%USERPROFILE%\.codex\config.toml`; Linux: `~/.codex/config.toml`.

```toml
[mcp_servers.local_all_in_one]
command = "cmd"
args = ["/d", "/c", "D:\\mcp\\client-stdio.cmd", "--client=codex"]
```

Ở Linux, dùng `command="bash"`, `args=["/path/to/mcp/client-stdio.sh", "--client=..."]`. Installer tự tạo các đường dẫn tương ứng. Sau khi sửa config, **đóng và mở lại ứng dụng AI**.

**Quan trọng:** Sử dụng stdio local không cần nhập Bearer token vào file cấu hình AI Client; bridge dùng token Gateway lưu riêng tại máy.

## 9. HTTP local — URL & token

Gateway mặc định chỉ nghe:

```text
http://127.0.0.1:31876/mcp
```

Cách kết nối HTTP (cho AI Client hỗ trợ Streamable HTTP):

1. Chạy `start.cmd` / `./start.sh`.
2. Tạo Bearer token **riêng cho từng AI Client**:

```cmd
cd /d D:\mcp
node mcp-gateway\cli.mjs add-client cursor-http
```

3. Lưu token trả về vào nơi an toàn. Token chỉ in một lần; nếu mất, tạo lại để thay thế.
4. Ví dụ Cursor (thay `YOUR_BEARER_TOKEN`):

```json
{
  "mcpServers": {
    "local-https": {
      "url": "http://127.0.0.1:31876/mcp",
      "headers": {"Authorization": "Bearer YOUR_BEARER_TOKEN"}
    }
  }
}
```

**Không cần dùng cả stdio và HTTP trong cùng một ứng dụng** nếu cả hai cùng trỏ tới đúng Gateway — sẽ hiển thị tools trùng.

## 10. HTTPS từ bên ngoài — Cloudflare Tunnel hoặc ngrok

HTTPS dùng **cùng Gateway** và giữ Gateway bind `127.0.0.1`; tunnel chuyển tiếp tới `http://127.0.0.1:31876`, đường dẫn `/mcp`.

```cmd
cd /d D:\mcp
mcp.cmd https:setup
mcp.cmd https:status
mcp.cmd https:switch
mcp.cmd https:disable
```

Linux: `./mcp.sh https:setup`, tương tự các lệnh khác.

| Command | Công dụng |
|---|---|
| `https:setup` | Chọn Cloudflare/ngrok, nhập hostname và token; cài CLI của nhà cung cấp nếu cần |
| `https:status` | In provider đang bật, HTTPS URL; **không** in token, không kiểm tra kết nối Internet thực |
| `https:switch` | Chuyển qua provider đã cấu hình, giữ nguyên các cấu hình khác; nếu chưa có thì hỏi thiết lập mới |
| `https:disable` | Dừng HTTPS tunnel, giữ Gateway và OpenAI Tunnel |

### Cloudflare (khuyến nghị sử dụng dài hạn)

1. Đăng nhập [Cloudflare Dashboard](https://one.dash.cloudflare.com/). Domain cần được quản lý/cấp quyền tại Cloudflare.
2. Vào **Networking → Tunnels**, tạo **remotely-managed tunnel** hoặc dùng tunnel đã có.
3. Tạo **Published application** hostname, ví dụ `mcp.example.com`, **Service URL** là `http://127.0.0.1:31876` (không thêm `/mcp` vào Service URL).
4. Tại tunnel chọn **Add a replica**, copy **tunnel token** (chuỗi thường bắt đầu `eyJ...`).
5. Chạy `mcp.cmd https:setup` → chọn `cloudflare` → nhập `mcp.example.com` → dán tunnel token (nhập ẩn).
6. Chạy `start.cmd` và xác nhận log của cloudflared trong `logs/cloudflare-tunnel.log`.
7. Từ AI Client có hỗ trợ remote HTTP, dùng URL `https://mcp.example.com/mcp` và Bearer token được tạo bằng `node mcp-gateway/cli.mjs add-client ...`.

**Chú ý:** Tunnel token **không** tự tạo hostname/route trong Cloudflare Dashboard; installer không yêu cầu Cloudflare API token có quyền quản lý DNS, nên bước 3 phải hoàn thành trước. Kết nối không mở port router.

### ngrok (phù hợp thử nghiệm)

1. Đăng ký/đăng nhập [ngrok Dashboard](https://dashboard.ngrok.com/), lấy **Authtoken**.
2. Lấy hostname HTTPS đã được cấp/đặt trước, ví dụ `example.ngrok.app` (nếu tài khoản không có domain cố định, hãy cấu hình hostname trong ngrok trước hoặc dùng Cloudflare).
3. Chạy `mcp.cmd https:setup` → `ngrok` → nhập hostname, rồi authtoken (nhập ẩn).
4. `start.cmd` sẽ chạy ngrok tới cổng local `31876` với hostname đã nhập.
5. AI Client dùng `https://example.ngrok.app/mcp` kèm `Authorization: Bearer ...`.

**Lưu ý:** Bản này dùng **hostname ổn định** để kiểm tra `Host`. URL ngẫu nhiên của ngrok/Cloudflare Quick Tunnel **không được tự hỗ trợ** nếu chưa cấu hình hostname. Không tắt kiểm tra `Host` chỉ để khắc phục lỗi 403.

### Tại sao phải có cả HTTPS tunnel token và MCP Bearer token?

- Cloudflare/ngrok token: cho phép daemon tạo đường hầm từ máy bạn tới nhà cung cấp, **không phải credential cho AI Client**.
- MCP Bearer token: xác thực **từng AI Client** tại Gateway. Cần giữ kín; mỗi client nên dùng token riêng.
- Tuỳ chọn Cloudflare Access/ngrok Traffic Policy là lớp bảo vệ bổ sung, phải kiểm tra xem AI Client có thể gửi đủ header xác thực hay không.
- `Host` khác hostname đã cấu hình sẽ bị trả **403**. `Origin` từ trình duyệt không được cấp quyền cũng bị từ chối.

## 11. Quyền, file secret và audit

- `mcp-local/.env` chỉ có `GIT_WRITE_ENABLED=false`. **Không ngăn một lệnh terminal thực thi `git commit`, `git push` hay xóa file**; đó là quyền của OS.
- `mcp-local/databases.json`: chứa PostgreSQL URLs, có thể chứa password.
- `tunnel-client/secrets/runtime-api-key`: OpenAI Runtime API key.
- `https-tunnel/secrets/cloudflare.token` hoặc `ngrok.token`: token HTTPS tunnel.
- `mcp-gateway/secrets/`: Gateway Bearer token và hash các client tokens.
- `logs/gateway-audit.jsonl`: audit tool name, session, client, status, không ghi full SQL hoặc nội dung lệnh.
- Không đưa các file cấu hình này lên Git hay gửi kèm báo lỗi; không chia sẻ URL/token công khai.
- Lệnh xóa file/folder **của tool chuyên dụng** có yêu cầu xác nhận theo chức năng có sẵn, nhưng CMD/PowerShell có thể xóa trực tiếp.

## 12. Lệnh tổng hợp (cheat sheet)

| Mục tiêu | Windows | Linux |
|---|---|---|
| Cài lần đầu | `setup.cmd` | `bash setup.sh` |
| Chạy toàn hệ thống | `start.cmd` | `./start.sh` |
| Dừng toàn hệ thống | `stop.cmd` | `./stop.sh` |
| Xem trạng thái | `status.cmd` | `./status.sh` |
| Test MCP tools | `check-mcp.cmd` | `./check-mcp.sh` |
| Đổi OpenAI key | `mcp.cmd config:key` | `./mcp.sh config:key` |
| Đổi Tunnel ID | `mcp.cmd config:tunnel` | `./mcp.sh config:tunnel` |
| Cấu hình lại OpenAI | `mcp.cmd config:openai` | `./mcp.sh config:openai` |
| Xem OpenAI config | `mcp.cmd config:show` | `./mcp.sh config:show` |
| Bỏ OpenAI | `mcp.cmd config:remove-openai` | `./mcp.sh config:remove-openai` |
| Tìm AI Client | `mcp.cmd clients:list` | `./mcp.sh clients:list` |
| Auto-cấu hình AI Client | `mcp.cmd clients:install` | `./mcp.sh clients:install` |
| Cấu hình riêng Cursor | `mcp.cmd clients:install cursor` | `./mcp.sh clients:install cursor` |
| Gỡ entry Cursor | `mcp.cmd clients:remove cursor` | `./mcp.sh clients:remove cursor` |
| Cài HTTPS | `mcp.cmd https:setup` | `./mcp.sh https:setup` |
| Đổi HTTPS provider | `mcp.cmd https:switch` | `./mcp.sh https:switch` |
| Xem HTTPS config | `mcp.cmd https:status` | `./mcp.sh https:status` |
| Tắt HTTPS | `mcp.cmd https:disable` | `./mcp.sh https:disable` |
| Thêm DB | `cd mcp-local && npm run db:add alias URL` | tương tự |
| Test DB | `cd mcp-local && npm run db:test alias` | tương tự |
| Xóa DB alias | `cd mcp-local && npm run db:remove alias` | tương tự |
| Xem DB alias | `cd mcp-local && npm run db:list` | tương tự |
| Thêm MCP Bearer token | `node mcp-gateway/cli.mjs add-client <name>` | tương tự |

## 13. Troubleshooting và kiểm thử E2E

1. `setup` dừng ở `npm install`: kiểm tra Node.js >=20, DNS, proxy và registry npm; chạy `cd mcp-local && npm install && npm run typecheck && npm test` để xem lỗi thật.
2. `check-mcp` thiếu Desktop tools: chỉ có trên Windows, kiểm tra `desktop-mcp/settings.json`, uv/python/window session; xem log stderr của aggregator.
3. Gateway không chạy: `status.cmd` và `logs/gateway-process.log`; kiểm tra cổng 31876 đang bị chương trình khác giữ.
4. ChatGPT chỉ thấy tool cũ: xác minh `tunnel-client` profile đang chạy `run-aggregate.cmd` / `run-aggregate.sh`; làm mới tool/actions của connector ChatGPT.
5. Claude/Cursor/Codex không thấy MCP: chạy `clients:list`, `clients:install <name>`, khởi động lại app; xem file JSON/TOML (phải giữ cú pháp đúng). AI Client phải hỗ trợ loại transport đã cấu hình.
6. HTTPS 403 Invalid Host: đối chiếu hostname và `mcp.cmd https:status`; kiểm tra Cloudflare/ngrok đang chuyển request về đúng upstream; không mở wildcard host.
7. HTTPS 401: thiếu hoặc sai `Authorization: Bearer <MCP_CLIENT_TOKEN>`; **không** dùng Cloudflare/ngrok tunnel token ở header này.
8. HTTPS 502: tunnel không tới được Gateway local; kiểm tra `start` và origin `http://127.0.0.1:31876`.
9. OpenAI tunnel không hoạt động: `doctor.cmd`; xem `logs/openai-tunnel.log`, quyền API key và Tunnel ID, profile đã tự tạo.
10. PostgreSQL không kết nối: chạy `db:test alias`; phân biệt mật khẩu DB, Docker port, pg_hba.conf, quyền SQL.

### Checklist E2E tối thiểu trên Windows

- [ ] `setup.cmd` cài xong, `npm run typecheck` và `npm test` đạt.
- [ ] `check-mcp.cmd` thấy Local + CursorTouch tools.
- [ ] `start.cmd` và `status.cmd` thấy Gateway và các tunnel được cấu hình.
- [ ] Claude/Cursor/Codex (ít nhất một client) gọi được `gateway_status` và `git_status`.
- [ ] Nếu cấu hình OpenAI, ChatGPT connector thấy tools mới và gọi được tool.
- [ ] Nếu cấu hình HTTPS, dùng **máy/mạng khác** truy cập MCP qua AI Client với Bearer token, gọi tool đọc, kiểm tra response/403/401.
- [ ] Hai AI Client đồng thời: thử `gateway_status` và kiểm tra khóa Desktop.
- [ ] `stop.cmd` dừng các tiến trình, `status.cmd` cho biết ngừng chạy.

**Quan trọng:** Các test tự động chủ yếu xác nhận parser, luồng CLI và giao thức giả lập. Chỉ khi checklist trên đạt với CursorTouch, OpenAI và HTTPS thật trên máy Windows mới được tuyên bố **E2E PASS**.

## 14. Nguồn tài liệu chính thức

- Cloudflare Tunnel: https://developers.cloudflare.com/tunnel/get-started/
- Cloudflare tunnel token: https://developers.cloudflare.com/tunnel/reference/tunnel-tokens/
- ngrok: https://ngrok.com/download/
- MCP protocol: https://modelcontextprotocol.io/
- CursorTouch: https://github.com/CursorTouch/Windows-MCP
