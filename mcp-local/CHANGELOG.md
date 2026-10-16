# Change log

## v2.4.0

- `.env` chỉ sử dụng `GIT_WRITE_ENABLED=false/true`.
- File/folder/source/Git/terminal: dùng absolute Windows paths ngoài mọi project allowlist, không cần `SOURCE_ROOT`.
- PostgreSQL: kết nối mọi alias từ `databases.json`, bỏ DB write allowlist.
- Bỏ các hard caps trong MCP: statement/connection/Git/terminal timeout, SQL result rows/affected rows, file bytes/read lines, directory bytes/depth/entries, terminal/Git/source output length.
- Giữ SQL DML preview-rollback-commit cùng one-time confirmation, giữ xác nhận cho file/folder/terminal; không tự hết hạn preview.
- Không bổ sung backup/restore, không có SQL Server.
