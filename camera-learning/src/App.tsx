import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { account } from './api';
import type { ParentUser, Profile, Progress, Difficulty } from './types';
import { GRADES, LEVELS, SUBJECTS } from './game/rules.mjs';
import type { SessionResult } from './components/GameScreen';
import type { WorldZoneId } from './game/world-hub/CityHubScene';
import { useProgressionStore } from './progression/progressionStore';
import { sfx } from './game/soundEffects';
import { WORLDS, getWorldForGrade } from './game/worlds';

const GameScreen = lazy(() =>
  import('./components/GameScreen').then((m) => ({ default: m.GameScreen }))
);
const CityHubScreen = lazy(() =>
  import('./components/CityHubScreen').then((m) => ({ default: m.CityHubScreen }))
);
const BuilderModeScreen = lazy(() =>
  import('./components/BuilderModeScreen').then((m) => ({ default: m.BuilderModeScreen }))
);
const DanceModeScreen = lazy(() =>
  import('./components/DanceModeScreen').then((m) => ({ default: m.DanceModeScreen }))
);
const DrivingModeScreen = lazy(() =>
  import('./components/DrivingModeScreen').then((m) => ({ default: m.DrivingModeScreen }))
);

type Screen =
  | 'home'
  | 'hub'
  | 'builder'
  | 'dance'
  | 'driving'
  | 'profile'
  | 'progress'
  | 'game'
  | 'summary'
  | 'security';
type AuthMode = 'login' | 'register' | 'recover';

const TEMP_PROFILE: Profile = {
  id: 'demo',
  name: 'Nhà thám hiểm',
  grade: 3,
  difficulty: 'medium',
  subject: 0,
};

const HERO_AVATARS = [
  { emoji: '🦊', title: 'Cáo Siêu Đẳng', bg: 'linear-gradient(135deg, #ffeaa7, #fab1a0)' },
  { emoji: '🐼', title: 'Gấu Trúc Võ Sư', bg: 'linear-gradient(135deg, #a8ff78, #78ffd6)' },
  { emoji: '🐲', title: 'Rồng Lửa Nhí', bg: 'linear-gradient(135deg, #ff9a9e, #fecfef)' },
  { emoji: '🦄', title: 'Kỳ Lân Phép Thuật', bg: 'linear-gradient(135deg, #e0c3fc, #8ec5fc)' },
  { emoji: '🦁', title: 'Sư Tử Dũng Cảm', bg: 'linear-gradient(135deg, #f6d365, #fda085)' },
  { emoji: '🤖', title: 'Robot Thông Thái', bg: 'linear-gradient(135deg, #89f7fe, #66a6ff)' },
  { emoji: '🐰', title: 'Thỏ Tên Lửa', bg: 'linear-gradient(135deg, #ffecd2, #fcb69f)' },
  { emoji: '🐯', title: 'Hổ Sấm Sét', bg: 'linear-gradient(135deg, #fddb92, #d1fdff)' },
];

function getProfileAvatarIndex(key: string, fallbackIndex = 0): number {
  try {
    const saved = window.localStorage.getItem('mm-avatar-' + key);
    if (saved !== null) {
      const idx = Number(saved);
      if (Number.isInteger(idx) && idx >= 0 && idx < HERO_AVATARS.length) return idx;
    }
  } catch {
    /* ignore */
  }
  return fallbackIndex % HERO_AVATARS.length;
}

function setProfileAvatarIndex(key: string, index: number) {
  try {
    window.localStorage.setItem('mm-avatar-' + key, String(index));
  } catch {
    /* ignore */
  }
}

function niceError(error: unknown) {
  return error instanceof Error ? error.message : 'Có lỗi xảy ra, thử lại nhé.';
}

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    sparkle: '✦',
    math: '✕',
    star: '★',
    play: '▶',
    trophy: '🏆',
    camera: '◎',
  };
  return <span aria-hidden="true">{paths[name] || name}</span>;
}

export default function App() {
  const [user, setUser] = useState<ParentUser | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [active, setActive] = useState<Profile | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [booting, setBooting] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [result, setResult] = useState<SessionResult | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [editProfile, setEditProfile] = useState<Profile | null>(null);
  const [demo, setDemo] = useState(false);
  const [demoProfile, setDemoProfile] = useState<Profile>(TEMP_PROFILE);

  const refreshProfiles = useCallback(async () => {
    const d = await account.profiles();
    setProfiles(d.profiles);
    return d.profiles;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await account.me();
        setUser(r.user);
        await refreshProfiles();
      } catch {
        /* anonymous */
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshProfiles]);

  const authComplete = async (u: ParentUser, code?: string) => {
    setUser(u);
    if (code) setRecoveryCode(code);
    setError('');
    setDemo(false);
    await refreshProfiles();
    setScreen('home');
  };

  const logout = async () => {
    try {
      await account.logout();
    } finally {
      setUser(null);
      setProfiles([]);
      setActive(null);
      setProgress(null);
      setError('');
      setDemo(false);
      setScreen('home');
    }
  };

  const openGame = (profile: Profile, isDemo = false, directArena = false) => {
    sfx.playPop();
    useProgressionStore.getState().loadProfile(profile.id);
    setActive(profile);
    setDemo(isDemo);
    setResult(null);
    setScreen(directArena ? 'game' : 'hub');
  };

  const enterZoneMode = (zone: WorldZoneId) => {
    if (zone === 'arena') setScreen('game');
    else setScreen(zone);
  };

  const saveWorldSession = useCallback(
    async (stats: { correct: number; asked: number; mistakes: number; coins: number; durationMs: number }) => {
      if (!active || demo) return;
      try {
        await account.saveResult({
          profileId: active.id,
          playId: crypto.randomUUID(),
          ...stats,
        });
      } catch (err) {
        setError('Chưa lưu được tiến độ: ' + niceError(err));
      }
    },
    [active, demo]
  );

  const gameDone = useCallback(
    async (value: SessionResult) => {
      useProgressionStore.getState().addReward('arena', value.coins, 60);
      setResult(value);
      setScreen('summary');
      if (!active || demo) return;
      try {
        await account.saveResult({
          profileId: active.id,
          playId: value.playId,
          correct: value.correct,
          asked: value.asked,
          mistakes: value.mistakes,
          coins: value.coins,
          durationMs: value.durationMs,
        });
      } catch (error) {
        setError('Chưa lưu được tiến độ: ' + niceError(error));
      }
    },
    [active, demo]
  );

  const viewProgress = async (profile: Profile) => {
    sfx.playPop();
    setActive(profile);
    setError('');
    setProgress(null);
    setScreen('progress');
    try {
      const d = await account.progress(profile.id);
      setProgress(d);
    } catch (err) {
      setError(niceError(err));
    }
  };

  if (booting)
    return (
      <div className="boot">
        <div className="boot-mascot">🐲</div>
        <div className="loader" />
        <h2>MONSTER MATH 3D</h2>
        <p>Đang khởi động đảo phép thuật 3D…</p>
      </div>
    );

  const modeLoadingFallback = (
    <div className="boot">
      <div className="boot-mascot">🏙️</div>
      <div className="loader" />
      <h2>MONSTER WORLD 3D</h2>
      <p>Đang tải thế giới 3D…</p>
    </div>
  );

  if (screen === 'hub' && active)
    return (
      <Suspense fallback={modeLoadingFallback}>
        <CityHubScreen
          profile={active}
          onEnterMode={enterZoneMode}
          onExit={() => setScreen('home')}
        />
      </Suspense>
    );

  if (screen === 'builder' && active)
    return (
      <Suspense fallback={modeLoadingFallback}>
        <BuilderModeScreen
          profile={active}
          onBackToHub={() => setScreen('hub')}
          onSaveSession={(s) => void saveWorldSession(s)}
        />
      </Suspense>
    );

  if (screen === 'dance' && active)
    return (
      <Suspense fallback={modeLoadingFallback}>
        <DanceModeScreen
          profile={active}
          onBackToHub={() => setScreen('hub')}
          onSaveSession={(s) => void saveWorldSession(s)}
        />
      </Suspense>
    );

  if (screen === 'driving' && active)
    return (
      <Suspense fallback={modeLoadingFallback}>
        <DrivingModeScreen
          profile={active}
          onBackToHub={() => setScreen('hub')}
          onSaveSession={(s) => void saveWorldSession(s)}
        />
      </Suspense>
    );

  if (screen === 'game' && active)
    return (
      <Suspense fallback={modeLoadingFallback}>
        <GameScreen profile={active} onExit={() => setScreen('hub')} onDone={gameDone} />
      </Suspense>
    );

  if (!user && screen === 'summary' && result && active)
    return (
      <div className="boot demo-finish">
        <div className="summary-panel">
          <div className="summary-trophy">🏆</div>
          <span className="eyebrow dark">CHIẾN THẮNG RỰC RỠ!</span>
          <h1>Con đã đánh bại Quái Vật 3D!</h1>
          <div className="summary-stars">
            {Array.from({ length: 3 }, (_, i) => (
              <span key={i} className={i < result.stars ? '' : 'dim'}>
                ★
              </span>
            ))}
          </div>
          <p>
            <strong>
              {result.correct}/{result.asked}
            </strong>{' '}
            câu đúng từ lần đầu · <strong>{result.coins} xu 🪙</strong> ·{' '}
            <strong>{result.stars} sao ⭐</strong>
          </p>
          <div className="demo-picker-box">
            <span className="tiny-label">CHỌN LỚP & MÔN HỌC CHO TRẬN TIẾP THEO</span>
            <div className="choose-grid grade-choices">
              {GRADES.map((g: number) => (
                <button
                  type="button"
                  key={g}
                  onClick={() => setDemoProfile((prev) => ({ ...prev, grade: g }))}
                  className={'choose ' + (demoProfile.grade === g ? 'selected' : '')}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
            <div className="choose-grid subject-choices">
              {SUBJECTS.map((s: { id: number; name: string; icon: string }) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => setDemoProfile((prev) => ({ ...prev, subject: s.id }))}
                  className={'choose ' + (demoProfile.subject === s.id ? 'selected' : '')}
                >
                  <b>{s.icon}</b>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <div className="summary-actions">
            <button className="btn btn-primary" onClick={() => openGame(demoProfile, true)}>
              ⚔ Chơi thử lần nữa
            </button>
            <button
              className="btn btn-outline"
              onClick={() => {
                setScreen('home');
                setResult(null);
              }}
            >
              Đăng ký để lưu tiến độ
            </button>
          </div>
        </div>
      </div>
    );

  if (!user)
    return (
      <AuthScreen
        mode={authMode}
        setMode={setAuthMode}
        onSuccess={authComplete}
        demoGrade={demoProfile.grade}
        setDemoGrade={(g) => setDemoProfile((prev) => ({ ...prev, grade: g }))}
        onDemo={() => openGame(demoProfile, true)}
      />
    );

  return (
    <div className="app-shell">
      {recoveryCode && (
        <div className="recovery-overlay">
          <div className="recovery-dialog" role="dialog" aria-modal="true">
            <div className="recovery-icon">🔐</div>
            <h2>Lưu mã khôi phục của phụ huynh</h2>
            <p>
              Nếu quên mật khẩu, mã này là cách khôi phục tài khoản. Mã chỉ được hiển thị một lần.
            </p>
            <code>{recoveryCode}</code>
            <button
              className="btn btn-soft btn-wide"
              onClick={() => void navigator.clipboard?.writeText(recoveryCode)}
            >
              Sao chép mã khôi phục
            </button>
            <button className="btn btn-primary btn-wide" onClick={() => setRecoveryCode('')}>
              Tôi đã lưu mã ở nơi an toàn
            </button>
          </div>
        </div>
      )}

      <header className="site-header">
        <div className="container header-inner">
          <button
            className="brand-logo"
            onClick={() => {
              setError('');
              setScreen('home');
            }}
          >
            <span className="brand-mark">M</span>
            <span className="brand-name">
              MONSTER <em>MATH 3D</em>
            </span>
          </button>
          <nav className="header-actions">
            <span className="hello-name">Xin chào, {user.email.split('@')[0]}! 👋</span>
            <button className="btn btn-ghost" onClick={() => setScreen('security')}>
              ⚙ Tài khoản
            </button>
            <button className="btn btn-outline" onClick={() => void logout()}>
              Đăng xuất
            </button>
          </nav>
        </div>
      </header>

      {error && (
        <div className="container">
          <div className="alert" role="alert">
            {error}
            <button onClick={() => setError('')}>×</button>
          </div>
        </div>
      )}

      {screen === 'home' && (
        <main>
          <div className="hero-section">
            <div className="container hero-content">
              <div className="hero-copy">
                <span className="eyebrow">✦ THẾ GIỚI 3D · HỌC QUA VẬN ĐỘNG · LỚP 1–5</span>
                <h1>
                  Biến bài học thành <span>đấu trường 3D kỳ thú!</span>
                </h1>
                <p>
                  Giơ ngón tay chọn đáp án, tung chưởng 3D đánh bại Vua Quái Vật và mở rương kho báu
                  lấp lánh. Mỗi câu trả lời đúng là một siêu năng lực mới!
                </p>
                <div className="hero-tags">
                  <span>🖐 Camera AI Nhận Diện Tay</span>
                  <span>🎮 Đồ Họa 3D Sống Động</span>
                  <span>📺 Chiếu Lên TV</span>
                  <span>🧠 4 Môn Học · 30.000 Câu Hỏi</span>
                </div>
              </div>
              <div className="hero-art">
                <div className="hero-blob">
                  <span className="hero-monster">👾</span>
                  <span className="hero-hero-floating">🦸</span>
                  <span className="hero-star s1">⭐</span>
                  <span className="hero-star s2">✨</span>
                  <span className="hero-chest">🎁</span>
                </div>
                <span className="hero-card">
                  <strong>+20 XU 🪙</strong>
                  <small>Bắn chưởng 3D cực đỉnh!</small>
                </span>
              </div>
            </div>
          </div>

          <section className="container dashboard-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow dark">ĐỘI QUÂN NHÍ</span>
                <h2>Chọn siêu anh hùng của bé</h2>
                <p>Mỗi bé có nhân vật, lớp học, cấp độ và kho báu riêng.</p>
              </div>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditProfile(null);
                  setScreen('profile');
                }}
              >
                ＋ Thêm siêu anh hùng
              </button>
            </div>

            {profiles.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">🏰</div>
                <h3>Chưa có nhà thám hiểm nào</h3>
                <p>Hãy tạo nhân vật đầu tiên cho bé để bắt đầu chinh phục Đảo Quái Vật 3D nhé!</p>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditProfile(null);
                    setScreen('profile');
                  }}
                >
                  ✦ Tạo hồ sơ đầu tiên
                </button>
              </div>
            ) : (
              <div className="profile-grid">
                {profiles.map((p, i) => {
                  const avatarIdx = getProfileAvatarIndex(p.id || p.name, i);
                  const avatar = HERO_AVATARS[avatarIdx];
                  const world = getWorldForGrade(p.grade);
                  return (
                    <article className="profile-card" key={p.id}>
                      <div className="profile-portrait" style={{ background: avatar.bg }}>
                        <span className="portrait-emoji">{avatar.emoji}</span>
                        <span className="portrait-badge">{avatar.title}</span>
                      </div>
                      <div className="profile-body">
                        <span className="tiny-label">
                          {world.worldEmoji} {world.worldName.toUpperCase()}
                        </span>
                        <h3>{p.name}</h3>
                        <div className="profile-meta">
                          <span>📘 Lớp {p.grade}</span>
                          <span>
                            {LEVELS.find((l: { id: string }) => l.id === p.difficulty)?.icon}{' '}
                            {LEVELS.find((l: { id: string }) => l.id === p.difficulty)?.name}
                          </span>
                        </div>
                        <div className="subject-line">
                          🎯 Môn: {SUBJECTS.find((s: { id: number }) => s.id === p.subject)?.name} ·{' '}
                          {world.bossEmoji} {world.bossName}
                        </div>
                        <button className="btn btn-primary play-btn" onClick={() => openGame(p)}>
                          <Icon name="play" /> VÀO ĐẤU TRƯỜNG 3D
                        </button>
                        <div className="profile-links">
                          <button onClick={() => void viewProgress(p)}>🏆 Thành tích</button>
                          <button
                            onClick={() => {
                              setEditProfile(p);
                              setScreen('profile');
                            }}
                          >
                            ⚙ Đổi môn / Lớp
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="container worlds-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow dark">BẢN ĐỒ PHIÊU LƯU 5 LỚP</span>
                <h2>5 Thế Giới 3D · 5 Vua Quái Vật Độc Đáo</h2>
                <p>Mỗi cấp lớp mở ra một hòn đảo 3D, cốt truyện và Boss riêng biệt!</p>
              </div>
            </div>
            <div className="worlds-grid">
              {GRADES.map((g: number) => {
                const w = WORLDS[g];
                return (
                  <div
                    key={g}
                    className="world-card"
                    style={{ borderColor: w.badgeColor + '80' }}
                  >
                    <div className="world-card-top" style={{ background: w.badgeColor + '22' }}>
                      <span className="world-emoji">{w.worldEmoji}</span>
                      <span className="world-boss-emoji">{w.bossEmoji}</span>
                    </div>
                    <div className="world-card-body">
                      <span className="world-grade-pill" style={{ background: w.badgeColor }}>
                        LỚP {g}
                      </span>
                      <h3>{w.worldName}</h3>
                      <p className="world-boss-label">Boss: {w.bossName}</p>
                      <small>{w.storyIntro}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="container how-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow dark">3 BƯỚC SIÊU VUI</span>
                <h2>Chơi bằng chính chuyển động của bé</h2>
              </div>
            </div>
            <div className="steps-grid">
              <div className="step-card">
                <div className="step-emoji">🖐️</div>
                <span>BƯỚC 01</span>
                <h3>Giơ 1–4 ngón tay chọn đáp án</h3>
                <p>
                  Camera AI đếm ngón tay ngay trên máy: 1 ngón = A, 2 ngón = B, 3 ngón = C, 4 ngón =
                  D. Hoặc chạm trực tiếp lên màn hình!
                </p>
              </div>
              <div className="step-card">
                <div className="step-emoji">🥊</div>
                <span>BƯỚC 02</span>
                <h3>Tung cú đấm phép thuật 3D</h3>
                <p>
                  Trả lời đúng sẽ nạp đầy năng lượng! Bé đấm nhẹ ra trước để anh hùng 3D bắn cầu lửa
                  hạ gục quái vật.
                </p>
              </div>
              <div className="step-card">
                <div className="step-emoji">🎁</div>
                <span>BƯỚC 03</span>
                <h3>Giơ 2 tay mở rương kho báu</h3>
                <p>
                  Khi quái vật 3D bị đánh bại, giơ cao cả 2 tay để bật nắp rương vàng, thu thập xu
                  và sao chiến thắng!
                </p>
              </div>
            </div>
          </section>
        </main>
      )}

      {screen === 'profile' && (
        <ProfileEditor
          initial={editProfile}
          onCancel={() => setScreen('home')}
          onSave={async (fields, avatarIdx) => {
            setBusy(true);
            setError('');
            try {
              if (editProfile) {
                await account.updateProfile(editProfile.id, fields);
                setProfileAvatarIndex(editProfile.id, avatarIdx);
                setProfileAvatarIndex(fields.name, avatarIdx);
              } else {
                const res = await account.addProfile(fields);
                if (res?.profile?.id) setProfileAvatarIndex(res.profile.id, avatarIdx);
                setProfileAvatarIndex(fields.name, avatarIdx);
              }
              await refreshProfiles();
              setScreen('home');
            } catch (err) {
              setError(niceError(err));
            } finally {
              setBusy(false);
            }
          }}
          onDelete={
            editProfile
              ? async () => {
                  if (!window.confirm('Xóa hồ sơ và toàn bộ lịch sử học của bé này?')) return;
                  setBusy(true);
                  try {
                    await account.removeProfile(editProfile.id);
                    await refreshProfiles();
                    setScreen('home');
                  } catch (err) {
                    setError(niceError(err));
                  } finally {
                    setBusy(false);
                  }
                }
              : undefined
          }
          busy={busy}
        />
      )}

      {screen === 'progress' && active && (
        <main className="container inner-page">
          <button className="back-link" onClick={() => setScreen('home')}>
            ← Quay lại đội quân
          </button>
          <div className="section-heading">
            <div>
              <span className="eyebrow dark">BẢNG VÀNG DANH DỰ</span>
              <h2>Kho báu & Thành tích của {active.name}</h2>
              <p>
                Lớp {active.grade} ·{' '}
                {SUBJECTS.find((x: { id: number }) => x.id === active.subject)?.name}
              </p>
            </div>
            <button className="btn btn-primary" onClick={() => openGame(active)}>
              ⚔ Chơi trận mới
            </button>
          </div>
          {progress ? (
            <>
              <div className="stat-grid">
                <Stat icon="⚔️" value={progress.summary.sessions || 0} name="Trận đã thắng" />
                <Stat
                  icon="🎯"
                  value={
                    progress.summary.asked
                      ? Math.round((progress.summary.correct / progress.summary.asked) * 100) + '%'
                      : '—'
                  }
                  name="Tỉ lệ đúng lần đầu"
                />
                <Stat icon="🪙" value={progress.summary.coins || 0} name="Xu kho báu" />
                <Stat
                  icon="🌟"
                  value={(progress.summary.correct || 0) + '/' + (progress.summary.asked || 0)}
                  name="Câu đúng / Tổng câu"
                />
              </div>
              <div className="panel">
                <h3>📜 Nhật ký chinh phục Đảo Quái Vật</h3>
                {progress.history.length === 0 ? (
                  <p>Chưa có trận đấu nào. Hãy bắt đầu trò chơi đầu tiên nhé!</p>
                ) : (
                  <div className="history-list">
                    {progress.history.map((h) => (
                      <div className="history-item" key={h.play_id}>
                        <div>
                          <strong>
                            ⚔ Đấu trường 3D · Lớp {h.grade} ·{' '}
                            {SUBJECTS.find((s: { id: number }) => s.id === h.subject)?.name || 'Toán'}
                          </strong>
                          <small>{new Date(h.created_at).toLocaleString('vi-VN')}</small>
                        </div>
                        <span className="history-reward-pill">
                          ✅ {h.correct}/{h.asked} đúng · 🪙 +{h.coins} xu
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="panel">Đang tải kho báu…</div>
          )}
        </main>
      )}

      {screen === 'summary' && active && result && (
        <main className="container summary-page">
          <div className="summary-panel">
            <div className="summary-trophy">🏆</div>
            <span className="eyebrow dark">NHIỆM VỤ 3D HOÀN THÀNH</span>
            <h1>Siêu đỉnh, {active.name} ơi!</h1>
            <p>Vua Quái Vật đã bị đánh bại và rương kho báu 3D đã thuộc về con!</p>
            <div className="summary-stars">
              {Array.from({ length: 3 }, (_, i) => (
                <span key={i} className={i < result.stars ? '' : 'dim'}>
                  ★
                </span>
              ))}
            </div>
            <div className="summary-badges">
              {result.stars === 3 && <span className="kid-medal">👑 Bách Phát Bách Trúng</span>}
              <span className="kid-medal">🥊 Dũng Sĩ Diệt Quái 3D</span>
              <span className="kid-medal">💎 Thợ Săn Kho Báu</span>
            </div>
            <div className="summary-stats">
              <div>
                <strong>
                  {result.correct}/{result.asked}
                </strong>
                <small>Đúng lần đầu</small>
              </div>
              <div>
                <strong>+{result.coins} 🪙</strong>
                <small>Xu nhận được</small>
              </div>
              <div>
                <strong>{Math.max(1, Math.ceil(result.durationMs / 60000))} phút</strong>
                <small>Thời gian</small>
              </div>
            </div>
            <div className="summary-actions">
              <button className="btn btn-primary" onClick={() => openGame(active, demo)}>
                ⚔ Chơi trận mới ngay
              </button>
              <button className="btn btn-soft" onClick={() => setScreen('home')}>
                🏰 Về trang chủ
              </button>
            </div>
          </div>
        </main>
      )}

      {screen === 'security' && <SecurityPanel user={user} onBack={() => setScreen('home')} />}

      <footer className="site-footer">
        MONSTER MATH 3D · Thế giới học tập vận động vui vẻ và an toàn cho trẻ em · Camera AI xử lý
        100% trên thiết bị, không ghi hình lên máy chủ.
      </footer>
    </div>
  );
}

function Stat({ icon, value, name }: { icon: string; value: string | number; name: string }) {
  return (
    <div className="stat-card">
      <span>{icon}</span>
      <strong>{value}</strong>
      <small>{name}</small>
    </div>
  );
}

function ProfileEditor({
  initial,
  onCancel,
  onSave,
  onDelete,
  busy,
}: {
  initial: Profile | null;
  onCancel: () => void;
  onSave: (p: Omit<Profile, 'id' | 'created_at'>, avatarIdx: number) => void;
  onDelete?: () => void;
  busy: boolean;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [grade, setGrade] = useState(initial?.grade || 3);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty || 'medium');
  const [subject, setSubject] = useState(initial?.subject ?? 0);
  const [avatarIdx, setAvatarIdx] = useState(() =>
    initial ? getProfileAvatarIndex(initial.id || initial.name, 0) : 0
  );

  const selectedAvatar = HERO_AVATARS[avatarIdx] || HERO_AVATARS[0];

  return (
    <main className="container inner-page">
      <button className="back-link" onClick={onCancel}>
        ← Quay lại
      </button>
      <div className="editor-layout">
        <div className="editor-intro">
          <span className="eyebrow dark">THIẾT LẬP SIÊU ANH HÙNG</span>
          <h1>{initial ? 'Chỉnh sửa hồ sơ bé' : 'Tạo siêu anh hùng mới'}</h1>
          <p>
            Chọn linh vật yêu thích, lớp học và môn học để hệ thống chuẩn bị 500 thử thách phù hợp
            nhất với bé!
          </p>
          <div className="intro-art-card" style={{ background: selectedAvatar.bg }}>
            <div className="intro-art-emoji">{selectedAvatar.emoji}</div>
            <strong>{name.trim() || 'Anh Hùng Nhí'}</strong>
            <span>
              {selectedAvatar.title} · Lớp {grade}
            </span>
          </div>
        </div>
        <form
          className="panel editor-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ name: name.trim(), grade, difficulty, subject }, avatarIdx);
          }}
        >
          <label className="field">
            <span>Tên gọi của bé</span>
            <input
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Bắp, Mimi, Minh Khôi…"
            />
          </label>
          <div className="field">
            <span>Chọn linh vật đại diện</span>
            <div className="choose-grid avatar-choices">
              {HERO_AVATARS.map((av, idx) => (
                <button
                  type="button"
                  key={av.emoji}
                  onClick={() => setAvatarIdx(idx)}
                  className={'choose avatar-choose ' + (avatarIdx === idx ? 'selected' : '')}
                  title={av.title}
                >
                  <span className="av-icon">{av.emoji}</span>
                  <small>{av.title.split(' ')[0]}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Bé đang học lớp mấy?</span>
            <div className="choose-grid grade-choices">
              {GRADES.map((g: number) => (
                <button
                  type="button"
                  key={g}
                  onClick={() => setGrade(g)}
                  className={'choose ' + (grade === g ? 'selected' : '')}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Độ khó thử thách</span>
            <div className="choose-grid level-choices">
              {LEVELS.map((l: { id: string; name: string; icon: string }) => (
                <button
                  type="button"
                  key={l.id}
                  onClick={() => setDifficulty(l.id as Difficulty)}
                  className={'choose ' + (difficulty === l.id ? 'selected' : '')}
                >
                  <b>{l.icon}</b>
                  {l.name}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Chọn môn học</span>
            <div className="choose-grid subject-choices">
              {SUBJECTS.map((s: { id: number; name: string; icon: string }) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => setSubject(s.id)}
                  className={'choose ' + (subject === s.id ? 'selected' : '')}
                >
                  <b>{s.icon}</b>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <button
            className="btn btn-primary btn-wide"
            disabled={busy || !name.trim()}
            type="submit"
          >
            {busy ? 'Đang lưu…' : '✦ ' + (initial ? 'Lưu thay đổi' : 'Tạo siêu anh hùng')}
          </button>
          {onDelete && (
            <button
              className="btn btn-danger btn-wide"
              disabled={busy}
              type="button"
              onClick={onDelete}
            >
              Xóa hồ sơ học sinh
            </button>
          )}
        </form>
      </div>
    </main>
  );
}

function AuthScreen({
  mode,
  setMode,
  onSuccess,
  demoGrade,
  setDemoGrade,
  onDemo,
}: {
  mode: AuthMode;
  setMode: (m: AuthMode) => void;
  onSuccess: (u: ParentUser, recoveryCode?: string) => Promise<void>;
  demoGrade: number;
  setDemoGrade: (g: number) => void;
  onDemo: () => void;
}) {
  const demoWorld = getWorldForGrade(demoGrade);
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState(''),
    [recovery, setRecovery] = useState(''),
    [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [newRecoveryCode, setNewRecoveryCode] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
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
        setError('Đổi mật khẩu thành công. Hãy đăng nhập và lưu mã khôi phục mới.');
      }
    } catch (err) {
      setError(niceError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-story">
        <a className="brand-logo inverse" href="/">
          <span className="brand-mark">M</span>
          <span className="brand-name">
            MONSTER <em>MATH 3D</em>
          </span>
        </a>
        <div className="auth-story-content">
          <span className="eyebrow">✦ GAME HỌC TẬP 3D TƯƠNG TÁC CAMERA</span>
          <h1>
            Học thông minh.
            <br />
            <em>Chơi 3D hết mình!</em>
          </h1>
          <p>
            Con dùng ngón tay và cử chỉ cơ thể để điều khiển Siêu Anh Hùng 3D, giải câu hỏi đánh bại
            Quái Vật và mở rương kho báu vàng!
          </p>
          <div className="auth-monster">
            <div className="auth-mascot-pair">
              <span className="mascot-hero">🦸</span>
              <span className="mascot-vs">⚡</span>
              <span className="mascot-boss">👾</span>
            </div>
            <span>✨</span>
            <span>⭐</span>
          </div>
          <div className="auth-feature">
            ✓ Đấu trường 3D sống động + hiệu ứng âm thanh vui nhộn
            <br />
            ✓ Camera AI đếm ngón tay & cú đấm ngay trên thiết bị
            <br />✓ Chương trình Lớp 1–5 · 4 môn học · 30.000 câu hỏi
          </div>
        </div>
        <div className="auth-foot">Dành cho phụ huynh đồng hành cùng con mỗi ngày.</div>
      </div>

      <div className="auth-right">
        <div className="auth-panel">
          <div className="auth-mobile-brand">✦ MONSTER MATH 3D</div>
          <div className="auth-demo auth-demo-top">
            <div className="demo-world-pills" aria-label="Chọn lớp chơi thử">
              {GRADES.map((g: number) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setDemoGrade(g)}
                  className={'demo-grade-pill' + (demoGrade === g ? ' active' : '')}
                >
                  {WORLDS[g].worldEmoji} Lớp {g}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-gold-3d btn-wide" onClick={onDemo}>
              🎮 Chơi thử {demoWorld.worldEmoji} {demoWorld.worldName}!
            </button>
            <small>
              Boss: {demoWorld.bossEmoji} {demoWorld.bossName} · Không cần tài khoản
            </small>
          </div>
          <div className="auth-divider">
            <span>HOẶC ĐĂNG NHẬP PHỤ HUYNH ĐỂ LƯU TIẾN ĐỘ</span>
          </div>
          <h2>
            {mode === 'login'
              ? 'Đăng nhập'
              : mode === 'register'
                ? 'Tạo tài khoản phụ huynh'
                : 'Khôi phục tài khoản'}
          </h2>
          <p>
            {mode === 'login'
              ? 'Cùng con tiếp tục hành trình vượt ải 3D nào!'
              : mode === 'register'
                ? 'Tạo hồ sơ riêng cho từng bé và theo dõi tiến độ học tập.'
                : 'Nhập mã khôi phục đã được cung cấp lúc đăng ký.'}
          </p>
          {newRecoveryCode && (
            <div className="recovery-box">
              <strong>🔐 Mã khôi phục mới của bạn</strong>
              <code>{newRecoveryCode}</code>
              <span>Hãy lưu mã này ở nơi an toàn. Mã chỉ hiển thị trong lần này.</span>
              <button
                className="btn btn-soft"
                type="button"
                onClick={() => void navigator.clipboard?.writeText(newRecoveryCode)}
              >
                Sao chép mã
              </button>
              <button className="btn btn-outline" onClick={() => setNewRecoveryCode('')}>
                Tôi đã lưu mã
              </button>
            </div>
          )}
          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={(e) => void submit(e)} className="auth-form">
            <label className="field">
              <span>Email phụ huynh</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@example.com"
              />
            </label>
            {mode !== 'recover' && (
              <label className="field">
                <span>Mật khẩu</span>
                <input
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
              <>
                <label className="field">
                  <span>Nhập lại mật khẩu</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
                <small className="password-rule">
                  Tối thiểu 10 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.
                </small>
              </>
            )}
            {mode === 'recover' && (
              <>
                <label className="field">
                  <span>Mã khôi phục 32 ký tự</span>
                  <input
                    required
                    maxLength={32}
                    value={recovery}
                    onChange={(e) => setRecovery(e.target.value.toUpperCase())}
                    placeholder="Mã khôi phục"
                  />
                </label>
                <label className="field">
                  <span>Mật khẩu mới</span>
                  <input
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
            <button
              className="btn btn-primary btn-wide"
              disabled={busy || Boolean(newRecoveryCode)}
              type="submit"
            >
              {busy
                ? 'Đang xử lý…'
                : mode === 'login'
                  ? 'Đăng nhập →'
                  : mode === 'register'
                    ? 'Tạo tài khoản →'
                    : 'Đặt lại mật khẩu →'}
            </button>
          </form>
          <div className="auth-switch">
            {mode === 'login' ? (
              <>
                <button
                  onClick={() => {
                    setMode('recover');
                    setError('');
                  }}
                >
                  Quên mật khẩu?
                </button>
                <span>
                  Chưa có tài khoản?{' '}
                  <button
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                  >
                    Đăng ký ngay
                  </button>
                </span>
              </>
            ) : (
              <button
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
              >
                ← Quay về đăng nhập
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SecurityPanel({ user, onBack }: { user: ParentUser; onBack: () => void }) {
  const [current, setCurrent] = useState(''),
    [next, setNext] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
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

  return (
    <main className="container inner-page">
      <button className="back-link" onClick={onBack}>
        ← Quay lại
      </button>
      <div className="editor-layout">
        <div className="editor-intro">
          <span className="eyebrow dark">BẢO MẬT</span>
          <h1>Tài khoản phụ huynh</h1>
          <p>{user.email}</p>
          <p>Tài khoản được bảo vệ bằng phiên đăng nhập HttpOnly và mật khẩu băm PBKDF2.</p>
        </div>
        <form className="panel editor-form" onSubmit={(e) => void save(e)}>
          <h2>Đổi mật khẩu</h2>
          {message && <div className="alert">{message}</div>}
          <label className="field">
            <span>Mật khẩu hiện tại</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Mật khẩu mới</span>
            <input
              type="password"
              minLength={10}
              autoComplete="new-password"
              required
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </label>
          <small className="password-rule">
            Tối thiểu 10 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.
          </small>
          <button className="btn btn-primary btn-wide" type="submit" disabled={busy}>
            {busy ? 'Đang cập nhật…' : 'Đổi mật khẩu'}
          </button>
        </form>
      </div>
    </main>
  );
}
