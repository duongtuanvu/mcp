# StudyTV Native v0.6 – TCL Android TV 11

Single Android foreground service; offline colored overlay, MediaSession Pause/Play,
and configured TLS WebSocket client to Cloudflare. One-time permission grants: Overlay,
Usage Access, Notification Access. Restarts on Android BOOT_COMPLETED.

## Install from iPhone with VRLink

Uninstall previous ephemeral debug-signed v0.5 first (only StudyTV):
`pm uninstall io.linhsumi.studytv`

Install `StudyTV-PoC-v0.6.apk` via VRLink. Open StudyTV once, grant three
permissions. Grade 3 has 1,000 offline questions built into APK
(250 Math, 250 English, 250 English Math, 250 Vietnamese).
Grades 1, 2, 4 and 5 are created on demand via gateway API and cached locally.

## Configure Cloudflare Gateway from iPhone – VRLink Shell
After the Worker is deployed and STUDYTV_DEVICE_TOKEN created:

```
am broadcast -a io.linhsumi.studytv.CONFIGURE_GATEWAY -n io.linhsumi.studytv/.QuizReceiver --es url wss://study.linhsumi.io.vn/ws/tv --es token <DEVICE_TOKEN>
```

Remote control from iPhone Shortcuts (Wi-Fi or 4G) uses HTTPS and a
**different** STUDYTV_ADMIN_TOKEN.

```http
POST https://study.linhsumi.io.vn/api/start
Authorization: Bearer <STUDYTV_ADMIN_TOKEN>
Content-Type: application/json

{"minutes":5,"questions":5}
```

Other endpoints: POST `/api/stop`, POST `/api/quiz`, GET `/api/status`,
POST `/api/banks/generate` body `{"grade":3}`, and
POST `/api/banks/select` body `{"grade":3}`.
All API requests require Authorization Bearer ADMIN_TOKEN.

## Existing VRLink ADB Shell commands retained

```
am broadcast -a io.linhsumi.studytv.START -n io.linhsumi.studytv/.QuizReceiver --ei minutes 5 --ei questions 5
am broadcast -a io.linhsumi.studytv.STOP -n io.linhsumi.studytv/.QuizReceiver
am broadcast -a io.linhsumi.studytv.STATUS -n io.linhsumi.studytv/.QuizReceiver
```

## Timer + performance

YouTube media/player and foreground-app state checks are **once per 30 seconds**,
not 1.5 seconds. This means up to ~30 seconds delayed detection of pause/play
and quiz threshold; a short pause/resume entirely between two samples may be
counted. No monitoring of other apps. Fail closed when Usage or MediaSession
access is missing. Watch time only accrues if checks show YouTube is frontmost
and playback state PLAYING. View time resets after each completed quiz.
The cloud does not run on TV. TV keeps a single outbound WSS connection.
Gateway reconnect backoff is 5–60s and heartbeat 60s.

Full grade bank is stored in files. Only one grade is active and each subject
deck loads lazily when needed. Previous APK fallback of 253 questions remains.

## Limitations
- Cloudflare Worker is not available until deployed and both secrets configured.
- 1,000 questions are deterministic templates, automatically validated for distinct
  texts and computable answers. They are **not AI-authored or independently
  reviewed against an official curriculum**. Review before production use.
- v0.6 is a PoC; TCL RAM and battery/CPU behaviour are not measured here.
- Debug APK signing changes each GitHub Actions job; reinstall from scratch.
- Never port-forward HTTP 8765. Local API is for trusted LAN only and uses its own key.

## v0.7 — question answer history

TCL v0.7 sends answered-question events over the existing TLS WebSocket, with
question text, selected answer, correct answer, correct/incorrect status,
answering time, and question presentation timestamp. A bounded 150-event
persistent internal queue retries after Wi-Fi reconnect and removes entries
after a gateway acknowledgement. It does NOT poll more frequently or create
a second service. The iPhone dashboard is https://study.linhsumi.io.vn/.

## v0.9 — Bắt đầu sử dụng

1. Cài StudyTV APK lên Android TV và mở ứng dụng.
2. Nhập tên đăng nhập, mật khẩu và tên hiển thị, chọn **Tạo tài khoản**.
   Nếu đã có tài khoản, nhập tên đăng nhập/mật khẩu và chọn **Đăng nhập**.
3. Cho phép 3 quyền Android: overlay, notification access và usage access.
4. Trên iPhone mở https://study.linhsumi.io.vn/ và đăng nhập bằng **cùng
   username/password**. Trang hiển thị trạng thái, Start/Stop và lịch sử cá nhân.

**Không cần mã ghép, Admin Token hay VRLink để đăng ký.**
TV không lưu mật khẩu, chỉ lưu token ngẫu nhiên do gateway cấp.
Mỗi TV gắn một tài khoản tại một thời điểm; đăng nhập tài khoản khác sẽ
đổi kết nối sang lịch sử của tài khoản đó.

## Stable-signed StudyTV Auto Update (v1.0 and newer)

The TV polls https://download.linhsumi.io.vn/studytv/latest.json about
60 seconds after starting its foreground service and every 6 hours thereafter.
When a greater versionCode is available, the TV offers **Cập nhật / Để sau**.
No APK is downloaded until a user selects Cập nhật. Declining defers the same
version for 24 hours. Active question overlays postpone the prompt.

Upon acceptance the TV uses Android DownloadManager. It verifies APK size,
SHA-256, package name, monotonically higher Android versionCode, and an exact
match to its currently installed APK signing certificate before opening the
standard Android package installer; users must confirm installation there.
On first use they may need to grant StudyTV permission to install apps from
unknown sources. This does not authorize silent installations.

All StudyTV releases starting with v1.0 are signed using the permanent PKCS12
keystore from GitHub Actions Secrets STUDYTV_SIGNING_KEY_B64 and
STUDYTV_SIGNING_PASSWORD. GitHub Actions validates the public signer SHA-256
before publishing to Cloudflare R2. The private key never goes into Git.

For testing, install signed v1.0 as a baseline. v1.0.1 is a separate release
built from the same signing key specifically to exercise the upgrade prompt.
Note v0.9 and older were signed by unrelated debug keys, so users must uninstall
their old debug APK once before installing signed v1.0. Local configuration
will reset on this one-time transition; Cloudflare account data is unaffected.

Each future release **must increment Android versionCode** and provide a matching
VERSION_CODE and VERSION in publish-apk-r2.py; otherwise no upgrade is offered.

## v1.0.2 — Sửa lỗi đăng ký / đăng nhập (05/11/2026)

Cloudflare Workers production WebCrypto rejects PBKDF2 calls with more than
100,000 iterations. Earlier account creation used 150,000 iterations and
therefore returned HTTP 500/HTML instead of a JSON auth response. The gateway
now uses 100,000 PBKDF2-HMAC-SHA256 iterations with unique salts and stores the
iteration count per account, retaining username/password rules and throttling.
Both iPhone web and TV report a clear HTTP error when a proxy/server returns
non-JSON. Signed APK v1.0.2 updates in place from v1.0/1.0.1 using the
user-approved StudyTV updater; no uninstall or lost local configuration.

## v1.0.4 — authenticated TV screen and synchronized playback timer

- TV main screen shows only Logout after successful sign-in. Logout stops the study mode, removes local credentials and requests device-token revocation without logging out the iPhone browser.
- The iPhone displays a minutes:seconds timer synchronized with the TV's confirmed Start and periodic playback samples; it pauses when TV stops recording YouTube playback. The interpolation between 30-second TV samples is an estimate.
- A new Start replaces the previous configuration and resets the watched video time and target answer count; Stop disables the current cycle.

## v1.0.6 — Đăng nhập bằng QR trên TV (06/11/2026)

1. Trên iPhone mở https://study.linhsumi.io.vn và tạo tài khoản hoặc đăng nhập.
2. Cài đè APK StudyTV qua VRLink, rồi mở StudyTV trên TV:
   `adb -s 192.168.1.4:5555 shell monkey -p io.linhsumi.studytv 1`
3. TV chưa đăng nhập tự hiện mã QR (hết 5 phút sẽ đổi mã tự động).
4. Trên iPhone, mở menu Dashboard → **Liên kết TV bằng QR** → **Quét QR trên TV**.
   Safari/Chrome xin quyền camera, quét QR, xác nhận liên kết với tài khoản đang đăng nhập.
   Nếu camera bị chặn, có thể nhập mã 32 ký tự hiển thị dưới QR.
5. TV tự nhận `deviceToken` do Gateway cấp, kết nối WebSocket và chỉ hiện nút Đăng xuất.
   Tắt/mở TV giữ phiên, đăng xuất sẽ hủy token và quay lại màn hình QR mới.

**Ba quyền Android cần được cấp riêng** (VRLink Terminal trên iPhone, không cần remote TV):

```bash
adb -s 192.168.1.4:5555 shell appops set io.linhsumi.studytv SYSTEM_ALERT_WINDOW allow
adb -s 192.168.1.4:5555 shell appops set io.linhsumi.studytv GET_USAGE_STATS allow
adb -s 192.168.1.4:5555 shell cmd notification allow_listener io.linhsumi.studytv/io.linhsumi.studytv.MediaListener
```

**Security:** QR chứa một mã ngẫu nhiên 128-bit, không chứa mật khẩu hay
`deviceToken`. Chỉ tài khoản đã đăng nhập trên Dashboard mới được chấp thuận
mã. TV giữ bí mật ngẫu nhiên 256-bit riêng biệt không có trong QR, dùng để
poll và nhận token. Mã có thời hạn 5 phút, dùng một lần. Token bị thu hồi khi
đăng xuất TV; phiên trên Dashboard không bị ảnh hưởng. JavaScript quét QR
được phục vụ cùng domain (Apache-2.0 vendored jsQR 1.4.0), camera chỉ xử lý
tại iPhone và dừng khi đóng hộp thoại. Chưa đăng nhập Dashboard thì không
thể chấp thuận QR. Tài khoản và lịch sử câu hỏi vẫn lưu theo user ID trên
Gateway, không xóa khi TV đăng xuất.

**Note:** Android sideload installer thường không tự mở app sau khi cài.
Dùng lệnh monkey ở bước 2. Nếu firmware TCL từ chối appops/notification
qua ADB, phải cấp quyền trong Settings TV.
