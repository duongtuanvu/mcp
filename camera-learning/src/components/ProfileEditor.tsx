import { useState } from 'react';
import type { Difficulty, Gender, Profile, ProfileFields } from '../types';
import { GRADES, LEVELS, SUBJECTS } from '../game/rules.mjs';
import { Button, Card, IconBack, IconLevel, IconTrash, Segmented, Switch } from '../ui';
import { HERO_AVATARS, HeroAvatar, avatarIndexOf } from './avatars';

const DAILY_LIMITS = [0, 15, 20, 30, 45, 60];
const BREAK_INTERVALS = [0, 10, 15, 20, 30];
const LEVEL_RANK: Record<string, number> = { medium: 1, hard: 2, 'very-hard': 3 };

/** Create or edit a child's profile: three short groups and one sticky save bar. */
export function ProfileEditor({
  initial,
  onCancel,
  onSave,
  onDelete,
  busy,
}: {
  initial: Profile | null;
  onCancel: () => void;
  onSave: (p: ProfileFields) => void;
  onDelete?: () => void;
  busy: boolean;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [grade, setGrade] = useState(initial?.grade || 3);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty || 'medium');
  const [subject, setSubject] = useState(initial?.subject ?? 0);
  const [gender, setGender] = useState<Gender>(initial?.gender || 'boy');
  const [dailyLimitMin, setDailyLimitMin] = useState(initial?.dailyLimitMin ?? 30);
  const [breakEveryMin, setBreakEveryMin] = useState(initial?.breakEveryMin ?? 15);
  const [autoLevel, setAutoLevel] = useState(initial?.autoLevel ?? true);
  const [avatarIdx, setAvatarIdx] = useState(() => (initial ? avatarIndexOf(initial, 0) : 0));

  return (
    <main className="page page-narrow">
      <button type="button" className="ui-link back-link" onClick={onCancel}>
        <IconBack size={20} /> Quay lại
      </button>
      <div className="editor-head">
        <HeroAvatar index={avatarIdx} size={72} />
        <div>
          <h1>{initial ? 'Sửa hồ sơ của bé' : 'Tạo hồ sơ cho bé'}</h1>
          <p className="muted">
            {name.trim() || 'Bé'} · Lớp {grade} · {SUBJECTS.find((s: { id: number }) => s.id === subject)?.name}
          </p>
        </div>
      </div>

      <form
        className="editor-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            name: name.trim(),
            grade,
            difficulty,
            subject,
            gender,
            avatar: avatarIdx,
            dailyLimitMin,
            breakEveryMin,
            autoLevel,
          });
        }}
      >
        <Card as="section" className="form-section" aria-labelledby="sec-child">
          <h2 id="sec-child">Về bé</h2>
          <label className="ui-field">
            <span className="ui-field-label">Tên gọi của bé</span>
            <input
              className="ui-input"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Bắp, Mimi, Minh Khôi…"
            />
          </label>
          <Segmented<Gender>
            label="Nhân vật 3D"
            value={gender}
            onChange={setGender}
            options={[
              { value: 'boy', label: 'Bé trai' },
              { value: 'girl', label: 'Bé gái' },
            ]}
          />
          <div className="ui-field">
            <span className="ui-field-label" id="avatar-label">
              Linh vật đại diện
            </span>
            <div className="avatar-grid" role="radiogroup" aria-labelledby="avatar-label">
              {HERO_AVATARS.map((av, idx) => (
                <button
                  type="button"
                  key={av.id}
                  role="radio"
                  aria-checked={avatarIdx === idx}
                  aria-label={av.title}
                  title={av.title}
                  className={'avatar-choice' + (avatarIdx === idx ? ' is-selected' : '')}
                  onClick={() => setAvatarIdx(idx)}
                >
                  <HeroAvatar index={idx} size={56} />
                  <span>{av.short}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card as="section" className="form-section" aria-labelledby="sec-learn">
          <h2 id="sec-learn" className="anchor">Học tập</h2>
          <Segmented<number>
            label="Lớp"
            value={grade}
            onChange={setGrade}
            options={GRADES.map((g: number) => ({ value: g, label: String(g) }))}
          />
          <Segmented<number>
            label="Môn học"
            wrap
            value={subject}
            onChange={setSubject}
            options={SUBJECTS.map((s: { id: number; name: string }) => ({ value: s.id, label: s.name }))}
          />
          <Segmented<Difficulty>
            label="Độ khó bắt đầu"
            value={difficulty}
            onChange={setDifficulty}
            options={LEVELS.map((l: { id: string; name: string }) => ({
              value: l.id as Difficulty,
              label: l.name,
              icon: <IconLevel size={18} level={LEVEL_RANK[l.id] || 1} />,
            }))}
          />
          <Switch
            label="Tự điều chỉnh độ khó"
            hint="Làm tốt 2 trận liền (từ 80% đúng ngay) sẽ lên một mức, gặp khó 2 trận liền sẽ lùi một mức."
            checked={autoLevel}
            onChange={setAutoLevel}
          />
        </Card>

        <Card as="section" className="form-section" aria-labelledby="sec-time">
          <h2 id="sec-time">Thời gian chơi</h2>
          <Segmented<number>
            label="Giới hạn mỗi ngày"
            wrap
            value={dailyLimitMin}
            onChange={setDailyLimitMin}
            options={DAILY_LIMITS.map((m) => ({ value: m, label: m === 0 ? 'Không giới hạn' : m + ' phút' }))}
          />
          <Segmented<number>
            label="Nhắc nghỉ giải lao sau mỗi"
            wrap
            value={breakEveryMin}
            onChange={setBreakEveryMin}
            options={BREAK_INTERVALS.map((m) => ({ value: m, label: m === 0 ? 'Không nhắc' : m + ' phút' }))}
          />
        </Card>

        {onDelete && (
          <button type="button" className="ui-link ui-link-danger delete-link" disabled={busy} onClick={onDelete}>
            <IconTrash size={20} /> Xóa hồ sơ này
          </button>
        )}

        <div className="save-bar">
          <div className="save-bar-inner">
            <Button variant="ghost" onClick={onCancel}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy || !name.trim()} className="save-button">
              {busy ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Tạo hồ sơ'}
            </Button>
          </div>
        </div>
      </form>
    </main>
  );
}
