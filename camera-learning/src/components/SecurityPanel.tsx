import { useState, type FormEvent } from 'react';
import { account } from '../api';
import type { ParentUser } from '../types';
import { Banner, Button, Card, IconBack, IconInfo } from '../ui';

const niceError = (error: unknown) =>
  error instanceof Error ? error.message : 'Có lỗi xảy ra, thử lại nhé.';

/** Parent account: change the password, or delete the account and all data. */
export function SecurityPanel({
  user,
  onBack,
  onDeleted,
}: {
  user: ParentUser;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteMessage, setDeleteMessage] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await account.changePassword(current, next);
      setMessage('Mật khẩu đã được thay đổi.');
      setCurrent('');
      setNext('');
    } catch (err) {
      setMessage(niceError(err));
    } finally {
      setBusy(false);
    }
  };

  const removeAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !window.confirm(
        'Xóa vĩnh viễn tài khoản, toàn bộ hồ sơ của các bé và lịch sử học? Không thể khôi phục.'
      )
    )
      return;
    setBusy(true);
    setDeleteMessage('');
    try {
      await account.deleteAccount(deletePassword);
      onDeleted();
    } catch (err) {
      setDeleteMessage(niceError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page page-narrow">
      <button type="button" className="ui-link back-link" onClick={onBack}>
        <IconBack size={20} /> Quay lại
      </button>
      <div className="editor-head">
        <div>
          <h1>Tài khoản phụ huynh</h1>
          <p className="muted">{user.email}</p>
        </div>
      </div>

      <div className="editor-form">
        <Card as="form" className="form-section" onSubmit={(e) => void save(e)}>
          <h2>Đổi mật khẩu</h2>
          {message && (
            <Banner tone="info" icon={<IconInfo />}>
              {message}
            </Banner>
          )}
          <label className="ui-field">
            <span className="ui-field-label">Mật khẩu hiện tại</span>
            <input
              className="ui-input"
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label className="ui-field">
            <span className="ui-field-label">Mật khẩu mới</span>
            <input
              className="ui-input"
              type="password"
              minLength={10}
              autoComplete="new-password"
              required
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            <span className="ui-field-hint">Tối thiểu 10 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.</span>
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang cập nhật…' : 'Đổi mật khẩu'}
          </Button>
        </Card>

        <Card as="form" className="form-section danger-zone" onSubmit={(e) => void removeAccount(e)}>
          <h2>Xóa tài khoản và dữ liệu</h2>
          <p className="muted">
            Xóa email phụ huynh, tất cả hồ sơ của các bé, lịch sử học và kho báu khỏi máy chủ. Thao tác này
            không thể hoàn tác.
          </p>
          {deleteMessage && (
            <Banner tone="bad" icon={<IconInfo />} role="alert">
              {deleteMessage}
            </Banner>
          )}
          <label className="ui-field">
            <span className="ui-field-label">Nhập mật khẩu để xác nhận</span>
            <input
              className="ui-input"
              type="password"
              autoComplete="current-password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </label>
          <Button variant="danger" type="submit" disabled={busy || !deletePassword}>
            Xóa vĩnh viễn tài khoản
          </Button>
        </Card>
      </div>
    </main>
  );
}
