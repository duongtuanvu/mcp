import { useState, type FormEvent } from 'react';
import { account } from '../api';
import type { Gender, ParentUser } from '../types';
import { GRADES } from '../game/rules.mjs';
import { getWorldForGrade } from '../game/worlds';
import {
  Banner,
  Button,
  Card,
  IconCheck,
  IconCopy,
  IconFingers,
  IconInfo,
  IconKey,
  IconPlay,
  IconPose,
  Segmented,
} from '../ui';
import { Brand } from './Brand';

export type AuthMode = 'login' | 'register' | 'recover';

const niceError = (error: unknown) =>
  error instanceof Error ? error.message : 'Có lỗi xảy ra, thử lại nhé.';

const TITLES: Record<AuthMode, [string, string]> = {
  login: ['Đăng nhập phụ huynh', 'Lưu tiến độ, đặt giới hạn thời gian và xem báo cáo của bé.'],
  register: ['Tạo tài khoản phụ huynh', 'Tạo hồ sơ riêng cho từng bé và theo dõi tiến độ học tập.'],
  recover: ['Khôi phục tài khoản', 'Nhập mã khôi phục đã được cung cấp lúc đăng ký.'],
};

/** Signed-out page: try the demo on the left, parent sign-in on the right. */
export function AuthScreen({
  mode,
  setMode,
  onSuccess,
  demoGrade,
  setDemoGrade,
  demoGender,
  setDemoGender,
  onDemo,
}: {
  mode: AuthMode;
  setMode: (m: AuthMode) => void;
  onSuccess: (u: ParentUser, recoveryCode?: string) => Promise<void>;
  demoGrade: number;
  setDemoGrade: (g: number) => void;
  demoGender: Gender;
  setDemoGender: (g: Gender) => void;
  onDemo: () => void;
}) {
  const demoWorld = getWorldForGrade(demoGrade);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [recovery, setRecovery] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newRecoveryCode, setNewRecoveryCode] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'register') {
        if (password !== confirm) throw Error('Mật khẩu nhập lại chưa khớp');
        const result = await account.register(email, password);
        await onSuccess(result.user, result.recoveryCode);
      } else if (mode === 'login') {
        const result = await account.login(email, password);
        await onSuccess(result.user);
      } else {
        const result = await account.recover(email, recovery, newPassword);
        setNewRecoveryCode(result.recoveryCode);
        setMode('login');
        setNotice('Đổi mật khẩu thành công. Hãy đăng nhập và lưu mã khôi phục mới.');
      }
    } catch (err) {
      setError(niceError(err));
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setNotice('');
  };

  return (
    <div className="auth-page">
      <header className="app-bar">
        <div className="app-bar-inner">
          <Brand onClick={() => window.location.assign('/')} />
          <a href="/">Trang chủ</a>
        </div>
      </header>

      <main className="auth-layout">
        <section className="auth-demo" aria-labelledby="auth-demo-title">
          <span className="eyebrow">Lớp 1–5 · Toán, Tiếng Việt, Tiếng Anh</span>
          <h1 id="auth-demo-title">Học mà như chơi, bằng chính chuyển động của bé</h1>
          <p className="auth-lead">
            Bé trả lời câu hỏi bằng cử chỉ trước camera để đánh bại quái vật 3D. Hình ảnh chỉ xử lý
            trên máy, không gửi đi đâu.
          </p>
          <ol className="auth-steps">
            <li>
              <span className="auth-step-icon">
                <IconFingers count={2} size={28} />
              </span>
              <span>
                <strong>Giơ ngón tay</strong> để chọn đáp án A, B, C, D
              </span>
            </li>
            <li>
              <span className="auth-step-icon">
                <IconPose pose="punch" size={28} />
              </span>
              <span>
                <strong>Đấm ra trước</strong> để tung chưởng
              </span>
            </li>
            <li>
              <span className="auth-step-icon">
                <IconPose pose="both" size={28} />
              </span>
              <span>
                <strong>Giơ hai tay</strong> để mở rương kho báu
              </span>
            </li>
          </ol>

          <Card className="demo-card">
            <h2 className="sr-only">Chơi thử ngay</h2>
            <Segmented<Gender>
              label="Nhân vật"
              value={demoGender}
              onChange={setDemoGender}
              options={[
                { value: 'boy', label: 'Bé trai' },
                { value: 'girl', label: 'Bé gái' },
              ]}
            />
            <Segmented<number>
              label="Lớp"
              value={demoGrade}
              onChange={setDemoGrade}
              options={GRADES.map((g: number) => ({ value: g, label: String(g) }))}
            />
            <Button size="lg" wide icon={<IconPlay size={22} />} onClick={onDemo} className="demo-cta">
              Chơi thử lớp {demoGrade}
            </Button>
            <p className="ui-field-hint demo-note">
              Không cần tài khoản · {demoWorld.worldName} · Boss: {demoWorld.bossName}
            </p>
          </Card>
        </section>

        <Card as="section" className="auth-panel" aria-labelledby="auth-form-title">
          <h2 id="auth-form-title">{TITLES[mode][0]}</h2>
          <p className="muted">{TITLES[mode][1]}</p>

          {newRecoveryCode && (
            <div className="recovery-box">
              <strong>
                <IconKey size={20} /> Mã khôi phục mới của bạn
              </strong>
              <code>{newRecoveryCode}</code>
              <span className="ui-field-hint">Hãy lưu mã này ở nơi an toàn. Mã chỉ hiển thị trong lần này.</span>
              <div className="recovery-box-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<IconCopy size={18} />}
                  onClick={() => void navigator.clipboard?.writeText(newRecoveryCode)}
                >
                  Sao chép mã
                </Button>
                <Button size="sm" onClick={() => setNewRecoveryCode('')}>
                  Tôi đã lưu mã
                </Button>
              </div>
            </div>
          )}
          {notice && (
            <Banner tone="good" icon={<IconCheck />}>
              {notice}
            </Banner>
          )}
          {error && (
            <Banner tone="bad" icon={<IconInfo />} role="alert">
              {error}
            </Banner>
          )}

          <form onSubmit={(e) => void submit(e)} className="form-stack">
            <label className="ui-field">
              <span className="ui-field-label">Email phụ huynh</span>
              <input
                className="ui-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@example.com"
              />
            </label>
            {mode !== 'recover' && (
              <label className="ui-field">
                <span className="ui-field-label">Mật khẩu</span>
                <input
                  className="ui-input"
                  type="password"
                  minLength={mode === 'register' ? 10 : undefined}
                  required
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                />
              </label>
            )}
            {mode === 'register' && (
              <label className="ui-field">
                <span className="ui-field-label">Nhập lại mật khẩu</span>
                <input
                  className="ui-input"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
                <span className="ui-field-hint">
                  Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.
                </span>
              </label>
            )}
            {mode === 'recover' && (
              <>
                <label className="ui-field">
                  <span className="ui-field-label">Mã khôi phục 32 ký tự</span>
                  <input
                    className="ui-input"
                    required
                    maxLength={32}
                    value={recovery}
                    onChange={(e) => setRecovery(e.target.value.toUpperCase())}
                    placeholder="Mã khôi phục"
                  />
                </label>
                <label className="ui-field">
                  <span className="ui-field-label">Mật khẩu mới</span>
                  <input
                    className="ui-input"
                    required
                    type="password"
                    minLength={10}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </label>
              </>
            )}
            <Button wide disabled={busy || Boolean(newRecoveryCode)} type="submit">
              {busy
                ? 'Đang xử lý…'
                : mode === 'login'
                  ? 'Đăng nhập'
                  : mode === 'register'
                    ? 'Tạo tài khoản'
                    : 'Đặt lại mật khẩu'}
            </Button>
          </form>

          <div className="auth-switch">
            {mode === 'login' ? (
              <>
                <button type="button" className="ui-link" onClick={() => switchMode('register')}>
                  Chưa có tài khoản? Đăng ký
                </button>
                <button type="button" className="ui-link ui-link-muted" onClick={() => switchMode('recover')}>
                  Quên mật khẩu?
                </button>
              </>
            ) : (
              <button type="button" className="ui-link" onClick={() => switchMode('login')}>
                Quay về đăng nhập
              </button>
            )}
          </div>
        </Card>
      </main>

      <footer className="app-foot">Camera AI xử lý 100% trên thiết bị, không ghi hình lên máy chủ.</footer>
    </div>
  );
}
