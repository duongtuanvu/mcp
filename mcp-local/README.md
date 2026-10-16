# MCP Local v2.4.0 — Windows General Purpose (no MCP quotas)

MCP Local tổng quát, **không gắn với eco3, excel_agent hay bất kỳ project nào**. Chạy qua tunnel hiện tại bằng `run-mcp.cmd` và `stdio`. File/folder, đọc source, Git và CMD/PowerShell nhận **đường dẫn tuyệt đối ở mọi ổ Windows mà tài khoản chạy MCP có quyền truy cập**. PostgreSQL nhận URL qua `databases.json` và dùng alias để chọn kết nối, không cần khai báo allowlist theo project hoặc database.

## Cấu hình

`.env` **chỉ có một biến**:

```ini
GIT_WRITE_ENABLED=false
```

Các biến `.env` cũ được code v2.4 bỏ qua. **Không cần** `SOURCE_ROOT`, `FILE_WRITE_PROJECTS`, `TERMINAL_PROJECTS`, `DB_WRITE_DATABASES`, `DB_MAX_ROWS` hay bất kỳ biến timeout/quota nào. URL PostgreSQL nằm ở `databases.json` (không commit lên Git):

```json
{
  "eco3": "postgresql://user:password@127.0.0.1:5432/eco3",
  "report": "postgresql://user:password@127.0.0.1:5433/report"
}
```

`postgresql://` và `postgres://` được hỗ trợ. `mssql://`/SQL Server **không** được hỗ trợ; bản này không có Backup/Restore database.

## Không có hard limits do MCP đặt

- SQL SELECT/metadata: không tự thêm `LIMIT 201`, không giới hạn số dòng output.
- SQL write (`INSERT`, `UPDATE`, `DELETE`): không giới hạn số dòng bị ảnh hưởng; vẫn kiểm tra **affected row count giống preview** trước commit, chạy preview ROLLBACK và bắt buộc xác nhận.
- File read/write/copy/move: không đặt trần kích thước theo MB. File write trực tiếp vẫn là text; file nhị phân có thể copy/move.
- Folder listing/copy/move: không đặt trần số mục, byte hay độ sâu. Có thể truyền `limit`/`maxDepth` nếu tự muốn xem ít hơn, nhưng mặc định không giới hạn.
- CMD/PowerShell và Git commands: không bị MCP tự ngắt sau timeout và không tự cắt output theo số ký tự. Các preview token là một lần sử dụng, không tự hết hạn theo TTL.

**Quan trọng:** Không giới hạn ở tầng MCP KHÔNG đồng nghĩa xử lý vô hạn. Bộ nhớ Node.js, dung lượng ổ, quyền Windows/PostgreSQL, giới hạn của database server, tunnel/proxy, kích thước câu trả lời ChatGPT và thời gian chờ của client vẫn tồn tại. Câu SQL trả hàng triệu dòng, folder rất lớn hoặc lệnh chạy mãi có thể làm treo/đứt MCP. Nên chủ động dùng phân trang SQL hoặc lọc kết quả khi cần, nhưng MCP không ép quota.

## Quyền thao tác và bảo vệ còn giữ

- Mọi thao tác **ghi/xóa file, folder, SQL**, chạy CMD/PowerShell đều dùng tool preview trước, cần bạn **xác nhận rõ** trước khi gọi execute. Preview token dùng một lần, khớp thao tác đã preview. Preview SQL có thể gây tác dụng phụ không rollback (sequence, external trigger).
- `GIT_WRITE_ENABLED=false` ẩn các **tool Git ghi** (`git_commit`, `git_stage`, `git_unstage`). Các tool Git đọc hoạt động với repo bất kỳ qua đường dẫn tuyệt đối.
- `GIT_WRITE_ENABLED=false` **không phải sandbox**: nếu quyền terminal đang bật, PowerShell/CMD có thể sửa Git hoặc file theo quyền Windows. Không dùng tài khoản Administrator, giữ bước duyệt terminal của ChatGPT.
- Các tool quản lý file vẫn chặn đụng đến thư mục `.git`, file credential/`.env`/`databases.json`, symlink/junction, xóa drive root; xóa thư mục không rỗng bị chặn; copy/move không đè file đích. Lệnh terminal có thể vượt qua các chặn này: phải duyệt kỹ.
- `DB_WRITE` giữ **DML** `INSERT/UPDATE/DELETE`; `UPDATE/DELETE` buộc có `WHERE`; `DDL`/`TRUNCATE` bị chặn. Credential PostgreSQL thực tế phải có quyền phù hợp.

## Cài trên Windows (nâng cấp tại chỗ từ v2.3.1)

1. Dừng tunnel hiện tại bằng `Ctrl+C` và sao lưu `D:\local-source-postgres-mcp`.
2. Giải nén ZIP, chép nội dung `local-source-postgres-mcp` vào `D:\local-source-postgres-mcp`; **giữ nguyên** `databases.json` và `run-mcp.cmd`. Không copy `.env` thực từ ZIP (ZIP không chứa file này).
3. Mở `D:\local-source-postgres-mcp\.env`, thay toàn bộ nội dung bằng `GIT_WRITE_ENABLED=false`. Các giá trị cũ nếu còn lại được bỏ qua, nhưng nên xóa để tránh nhầm lẫn.
4. Chạy CMD:

   ```cmd
   cd /d D:\local-source-postgres-mcp
   install-windows.cmd
   ```

5. Sau khi cả `typecheck` và `npm test` thành công, khởi động tunnel như cũ:

   ```powershell
   cd D:\mcp-tunnel
   .\tunnel-client.exe run --profile local-source-db
   ```

6. Nếu connector ChatGPT vẫn chỉ thấy tool cũ, **refresh danh sách actions** trong cấu hình connector hiện tại, rồi mở chat mới. Không phải tạo lại Tunnel ID.

## Ví dụ yêu cầu ChatGPT

- `Sử dụng MCP Local, đọc toàn bộ file D:\Projects\eco3-std\README.md.`
- `Git status/diff của D:\Projects\eco3-std; không stage và không commit.`
- `Sử dụng folder_create_preview để tạo D:\Temp\my-test, cho tôi xem và chờ xác nhận.`
- `Preview lệnh PowerShell tại C:\Temp, chờ tôi xác nhận trước khi chạy.`
- `Liệt kê database và query SELECT bằng alias eco3; không tự cắt số dòng trả về.`

**Kiểm thử:** Unit/integration filesystem chạy offline trên Linux bằng mocks, không phải full dependencies real MCP SDK; chưa thử CMD/PowerShell hay PostgreSQL thực trên Windows. Bạn phải chạy `install-windows.cmd` để xác nhận chính thức.
