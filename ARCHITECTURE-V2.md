# MCP All-in-One V2 — Architecture

## 1. Tổng thể

~~~mermaid
flowchart TB
  CLIENT["ChatGPT / Claude / Cursor / Mobile"]
  CLIENT -->|"HTTPS + OAuth / Bearer"| DNS["Cloudflare: pc-device.linhsumi.io.vn"]
  DNS --> TUNNEL["Tunnel riêng của mỗi PC"]
  SETUP["PC mới: setup.cmd tự tạo Device ID + ECDSA Key"] -->|"Challenge + signed register"| WORKER["Provisioning Worker"]
  WORKER <--> D1[("D1 device_registrations + challenges")]
  WORKER -->|"Tạo Tunnel, DNS CNAME, ingress"| TUNNEL
  subgraph WINDOWS["PC chạy Windows — MCP V2"]
    TUNNEL -->|"localhost:8386 (mặc định)"| GATEWAY
    subgraph S0["Session 0 — Windows Service LocalService"]
      GATEWAY["Gateway HTTP MCP + OAuth"]
      GATEWAY <--> AGG["Core Aggregator"]
      AGG --> FILE["File / Folder / Terminal"]
      AGG --> GIT["Git / Database"]
    end
    subgraph USER["Interactive Windows Session — chỉ sau login"]
      GUI["GUI Agent chạy ẩn"]
      GUI --> DESKTOP["Desktop: Observe / Act / WaitFor"]
      GUI --> BROWSER["Browser: Playwright Chrome/Edge riêng"]
      DASH["Dashboard localhost:8888"]
    end
    GATEWAY <-->|"Loopback: random port + bearer, NTFS ACL"| GUI
  end
~~~

## 2. Trạng thái trước và sau login

~~~mermaid
stateDiagram-v2
    [*] --> Boot
    Boot --> CoreReady: Windows Service Automatic
    CoreReady --> GuiReady: User login, Startup launcher
    GuiReady --> CoreReady: User logout / GUI agent offline
    CoreReady --> CoreReady: File / Terminal / Git / Database
    GuiReady --> GuiReady: Core + GUI tools
    CoreReady --> [*]: Windows Shutdown
~~~

| Trạng thái | Gateway + Tunnel | Core tools | Desktop/Browser |
|---|---|---|---|
| Boot chưa login | Service tự chạy (cần test PC2) | Có nếu LocalService có quyền | Không |
| Đã login | Hoạt động | Hoạt động | Agent chạy ẩn |
| Lock screen | Hoạt động | Hoạt động | Có thể bị Windows hạn chế |
| Logout | Hoạt động | Hoạt động | Agent offline |

## 3. One-click Auto Registration (không cần activation code)

~~~mermaid
sequenceDiagram
    participant PC as Setup PC2
    participant W as Cloudflare Worker
    participant DB as D1
    participant CF as Cloudflare API
    PC->>PC: Tạo và giữ ECDSA Private Key + Public Key + Device ID
    PC->>W: POST /api/challenge (Device ID, Public Key)
    W->>DB: Lưu nonce hash, expires + key hash
    W-->>PC: challengeId, nonce (một lần)
    PC->>PC: Ký nonce + Device ID + port bằng Private Key
    PC->>W: POST /api/register (public key, chữ ký, challenge, port)
    W->>W: Xác minh chữ ký; không nhận Private Key
    W->>DB: Consume challenge một lần
    W->>DB: INSERT OR IGNORE unique Device ID, bind Public Key, kiểm tra quota
    alt Thiết bị mới
        W->>CF: Tạo Tunnel + ingress + DNS CNAME
    else Thiết bị đã đăng ký
        W->>CF: Tái dùng Tunnel theo Device ID
    end
    W->>DB: phase=ready
    W-->>PC: Tunnel Token + hostname + MCP URL
    PC->>PC: Cài Windows Service + OAuth + GUI startup
~~~

Worker không xử lý các request MCP thường ngày. Tunnel đã tồn tại nhận request HTTPS qua Cloudflare tới Gateway local. Dashboard 8888 luôn localhost-only.

## 4. Trust boundaries

- **Internet:** MCP endpoint của mỗi PC yêu cầu OAuth/Bearer; tuyệt đối không forward Dashboard, GUI Agent hoặc Core port trực tiếp.
- **Service (Session 0):** LocalService với quyền NTFS tối thiểu. Không thể điều khiển desktop tương tác chỉ bằng service.
- **GUI (interactive session):** GUI Agent có bearer secret ngẫu nhiên lưu tại runtime/gui-agent/gui-agent.json và ACL Windows; bind 127.0.0.1 với port tạm thời.
- **Core → GUI:** mcp-gateway/gui-bridge.mjs chỉ nhận namespace desktop__, browser__, remote__; tools/list động khi login/logout.
- **Cloudflare Admin:** CF_API_TOKEN, PROVISION_ADMIN_KEY và D1 không nằm trong ZIP. API auto-register cho phép mọi máy tự đăng ký, có quota nhưng không xác minh người có quyền cài.
- **Device Identity:** Private Key ECDSA P-256 lưu tại extensions/secrets/device.json dưới ACL trên PC, Worker chỉ lưu Public Key. Xóa/di chuyển identity sang thư mục khác có thể biến cùng PC thành đăng ký mới; không có hardware fingerprint tin cậy.
- **MCP gốc:** D:\mcp, port 31876, mcp.linhsumi.io.vn KHÔNG tham gia V2; PC1 V2 test chỉ dùng port 31877.
- **Port V2:** auto chọn 8386–49151 một lần, lưu gateway-port.json; không tự đổi sau khi đã provision Tunnel.
- **CNAME:** cần để hostname pc-device.linhsumi.io.vn được định tuyến về đúng Tunnel; Worker tự tạo khi provisioning.

## 5. Mốc test (22/10/2026)

Đã PASS: Worker auto-register với chữ ký ECDSA, challenge dùng một lần, 100 lần đăng ký cùng danh tính chỉ một Tunnel/DNS; Gateway Hybrid test trên PC1, HTTPS/OAuth/Browser V2; GUI offline Core healthy. Chưa xác minh deploy Worker/D1 mới, cài Windows Service và reboot **trước login**, Browser Hybrid và Desktop Type→Save end-to-end trên PC mới.

Xem README-V2.md để cài đặt, vận hành, log, khắc phục lỗi và danh sách nghiệm thu.
