import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { account } from './api';
import type {
  ParentUser,
  Profile,
  ProfileFields,
  Progress,
  Difficulty,
  Gender,
  SessionStats,
} from './types';
import { GRADES, LEVELS, SUBJECTS, effectiveLevel } from './game/rules.mjs';
import type { SessionResult } from './components/GameScreen';
import type { WorldZoneId } from './game/world-hub/CityHubScene';
import { useProgressionStore, type MoveEvents } from './progression/progressionStore';
import { sfx } from './game/soundEffects';
import { WORLDS, getWorldForGrade } from './game/worlds';
import { PlayGuard } from './components/PlayGuard';
import { ParentReport } from './components/ParentReport';
import { enqueueResult, flushResults } from './sync/resultQueue';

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
const TutorialScreen = lazy(() =>
  import('./components/TutorialScreen').then((m) => ({ default: m.TutorialScreen }))
);
const DrivingModeScreen = lazy(() =>
  import('./components/DrivingModeScreen').then((m) => ({ default: m.DrivingModeScreen }))
);

type Screen =
  | 'home'
  | 'hub'
  | 'tutorial'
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
  gender: 'boy',
  avatar: -1,
  dailyLimitMin: 0,
  breakEveryMin: 15,
  autoLevel: true,
};

const GENDERS: Array<{ id: Gender; name: string; icon: string }> = [
  { id: 'boy', name: 'Bé trai', icon: '👦' },
  { id: 'girl', name: 'Bé gái', icon: '👧' },
];

const DAILY_LIMITS = [0, 15, 20, 30, 45, 60];
const BREAK_INTERVALS = [0, 10, 15, 20, 30];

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

/** The avatar now lives on the profile (synced); older profiles fall back to this device's choice. */
function avatarIndexOf(profile: Profile, fallbackIndex = 0): number {
  if (profile.avatar >= 0 && profile.avatar < HERO_AVATARS.length) return profile.avatar;
  return getProfileAvatarIndex(profile.id || profile.name, fallbackIndex);
}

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

interface AfterGame {
  events: MoveEvents | null;
  level: { change: 'up' | 'down'; level: Difficulty } | null;
}

/** Shown on the battle summary: level moved up/down, movement goal reached, stickers unlocked. */
function AfterGameNotes({ info }: { info: AfterGame | null }) {
  if (!info) return null;
  const levelName = info.level
    ? LEVELS.find((l: { id: string }) => l.id === info.level?.level)?.name
    : '';
  const events = info.events;
  if (!info.level && !(events && (events.goalReached || events.newStickers.length))) return null;
  return (
    <div className="summary-notes">
      {info.level && (
        <div className={'summary-note ' + info.level.change}>
          {info.level.change === 'up'
            ? `📈 Con làm rất tốt! Trận sau sẽ lên cấp độ ${levelName}.`
            : `🌱 Trận sau sẽ chơi ở cấp độ ${levelName} để con luyện cho thật vững.`}
        </div>
      )}
      {events?.goalReached && (
        <div className="summary-note goal">
          🎉 Đạt mục tiêu vận động hôm nay! +{events.bonusCoins} xu thưởng
        </div>
      )}
      {events?.newStickers.map((s) => (
        <div className="summary-note goal" key={s.id}>
          {s.emoji} Sticker mới: <strong>{s.name}</strong>
        </div>
      ))}
    </div>
  );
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
  /** What the last finished battle changed: movement goal / stickers and the auto level. */
  const [afterGame, setAfterGame] = useState<AfterGame | null>(null);
  const [toast, setToast] = useState('');
  const levels = useProgressionStore((s) => s.data.levels);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Count body movements towards today's goal and announce a reached goal / new stickers. */
  const trackMoves = useCallback((moves: number): MoveEvents => {
    const events = useProgressionStore.getState().addMoves(moves);
    const parts: string[] = [];
    if (events.goalReached)
      parts.push(`🎉 Đạt mục tiêu vận động hôm nay! +${events.bonusCoins} xu`);
    for (const sticker of events.newStickers) parts.push(`${sticker.emoji} Sticker mới: ${sticker.name}`);
    if (parts.length) {
      sfx.playChest();
      setToast(parts.join(' · '));
    }
    return events;
  }, []);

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
        // Results that could not be saved last time (offline, closed tab) go up now.
        void flushResults().then((left) => {
          if (left > 0)
            setError(`Còn ${left} kết quả chưa gửi được lên máy chủ. Ứng dụng sẽ tự gửi lại khi có mạng.`);
        });
      } catch {
        /* anonymous */
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshProfiles]);

  /** Queue first, send second: a finished game is never lost to a dropped connection. */
  const saveSession = useCallback(async (profileId: string, playId: string, stats: SessionStats) => {
    const left = await enqueueResult({ profileId, playId, ...stats });
    setError(
      left > 0
        ? `Đang chờ mạng để lưu ${left} kết quả. Kết quả vẫn được giữ trên máy và sẽ tự gửi lại.`
        : ''
    );
  }, []);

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
    useProgressionStore
      .getState()
      .loadProfile(profile.id, { sync: !isDemo && Boolean(user), gender: profile.gender });
    setActive(profile);
    setDemo(isDemo);
    setResult(null);
    setAfterGame(null);
    // First time for this child on this device: practise the gestures before anything is scored.
    const practised = useProgressionStore.getState().data.tutorialDone;
    setScreen(directArena ? 'game' : practised ? 'hub' : 'tutorial');
  };

  const enterZoneMode = (zone: WorldZoneId) => {
    if (zone === 'arena') setScreen('game');
    else setScreen(zone);
  };

  const saveWorldSession = useCallback(
    (stats: SessionStats) => {
      trackMoves(stats.moves);
      if (!active || demo) return;
      const difficulty =
        stats.mode === 'dance'
          ? active.difficulty
          : effectiveLevel(active, useProgressionStore.getState().data.levels, stats.subject);
      void saveSession(active.id, crypto.randomUUID(), { ...stats, difficulty });
    },
    [active, demo, saveSession, trackMoves]
  );

  const gameDone = useCallback(
    (value: SessionResult) => {
      const store = useProgressionStore.getState();
      const played = active ? effectiveLevel(active, store.data.levels, active.subject) : undefined;
      store.addReward('arena', value.coins, 60);
      const events = trackMoves(value.moves);
      // Auto level: this battle may move the next one up or down a level.
      const level = active?.autoLevel
        ? store.recordBattle(active.subject, active.difficulty, value.correct, value.asked)
        : null;
      setAfterGame({ events, level: level?.change ? { change: level.change, level: level.level } : null });
      setToast('');
      setResult(value);
      setScreen('summary');
      if (!active || demo) return;
      const { playId, stars: _stars, ...stats } = value;
      void saveSession(active.id, playId, { ...stats, difficulty: played });
    },
    [active, demo, saveSession, trackMoves]
  );

  const leavePlay = () => {
    useProgressionStore.getState().flushSync();
    setScreen('home');
  };

  const viewProgress = async (profile: Profile) => {
    sfx.playPop();
    setActive(profile);
    setError('');
    setProgress(null);
    setScreen('progress');
    // Weak-topic stats and the review queue live in the child's synced world state.
    useProgressionStore.getState().loadProfile(profile.id, { sync: true, gender: profile.gender });
    try {
      await flushResults();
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

  // Every play screen for a child sits inside one PlayGuard, so the wake lock, the rest reminder
  // and the daily limit keep counting while the child moves between the city and the game modes.
  const playing =
    active &&
    (screen === 'hub' ||
      screen === 'tutorial' ||
      screen === 'builder' ||
      screen === 'dance' ||
      screen === 'driving' ||
      screen === 'game');
  if (playing && active) {
    // With auto level on, each mode plays at the level the child has earned in that subject.
    const arenaProfile = { ...active, difficulty: effectiveLevel(active, levels, active.subject) };
    const mathProfile = { ...active, difficulty: effectiveLevel(active, levels, 0) };
    return (
      <PlayGuard profile={active} onExit={leavePlay} notice={toast}>
        <Suspense fallback={modeLoadingFallback}>
          {screen === 'hub' && (
            <CityHubScreen
              profile={active}
              onEnterMode={enterZoneMode}
              onExit={leavePlay}
              onOpenTutorial={() => setScreen('tutorial')}
            />
          )}
          {screen === 'tutorial' && (
            <TutorialScreen
              profile={active}
              onFinish={() => {
                useProgressionStore.getState().completeTutorial();
                setScreen('hub');
              }}
            />
          )}
          {screen === 'builder' && (
            <BuilderModeScreen
              profile={mathProfile}
              onBackToHub={() => setScreen('hub')}
              onSaveSession={saveWorldSession}
            />
          )}
          {screen === 'dance' && (
            <DanceModeScreen
              profile={active}
              onBackToHub={() => setScreen('hub')}
              onSaveSession={saveWorldSession}
            />
          )}
          {screen === 'driving' && (
            <DrivingModeScreen
              profile={mathProfile}
              onBackToHub={() => setScreen('hub')}
              onSaveSession={saveWorldSession}
            />
          )}
          {screen === 'game' && (
            <GameScreen profile={arenaProfile} onExit={() => setScreen('hub')} onDone={gameDone} />
          )}
        </Suspense>
      </PlayGuard>
    );
  }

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
            câu đúng từ lần đầu · <strong>{result.coins} xu 💰</strong> ·{' '}
            <strong>{result.stars} sao ⭐</strong>
          </p>
          <AfterGameNotes info={afterGame} />
          <div className="demo-picker-box">
            <span className="tiny-label">CHỌN NHÂN VẬT, LỚP & MÔN HỌC CHO TRẬN TIẾP THEO</span>
            <div className="choose-grid gender-choices">
              {GENDERS.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  onClick={() => setDemoProfile((prev) => ({ ...prev, gender: g.id }))}
                  className={'choose ' + (demoProfile.gender === g.id ? 'selected' : '')}
                >
                  <b>{g.icon}</b>
                  {g.name}
                </button>
              ))}
            </div>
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
        demoGender={demoProfile.gender}
        setDemoGender={(g) => setDemoProfile((prev) => ({ ...prev, gender: g }))}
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
                  <span>🖐 Camera AI Nhận Diện Tay & Cơ Thể</span>
                  <span>🎮 Đồ Họa 3D Sống Động</span>
                  <span>📺 Chiếu Lên TV</span>
                  <span>🧠 4 Môn Học · Hơn 24.000 Câu Hỏi</span>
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
                  <strong>+20 XU 💰</strong>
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
                  const avatar = HERO_AVATARS[avatarIndexOf(p, i)];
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
                          <span>{p.gender === 'girl' ? '👧 Bé gái' : '👦 Bé trai'}</span>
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
                          <button onClick={() => void viewProgress(p)}>📊 Báo cáo học tập</button>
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
          onSave={async (fields) => {
            setBusy(true);
            setError('');
            try {
              if (editProfile) {
                await account.updateProfile(editProfile.id, fields);
                setProfileAvatarIndex(editProfile.id, fields.avatar);
              } else {
                const res = await account.addProfile(fields);
                if (res?.profile?.id) setProfileAvatarIndex(res.profile.id, fields.avatar);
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
        <ParentReport
          profile={active}
          progress={progress}
          onBack={() => setScreen('home')}
          onPlay={() => openGame(active)}
          onEdit={() => {
            setEditProfile(active);
            setScreen('profile');
          }}
        />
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
            <AfterGameNotes info={afterGame} />
            <div className="summary-stats">
              <div>
                <strong>
                  {result.correct}/{result.asked}
                </strong>
                <small>Đúng lần đầu</small>
              </div>
              <div>
                <strong>+{result.coins} 💰</strong>
                <small>Xu nhận được</small>
              </div>
              <div>
                <strong>{Math.max(1, Math.ceil(result.durationMs / 60000))} phút</strong>
                <small>Thời gian</small>
              </div>
              {result.moves > 0 && (
                <div>
                  <strong>{result.moves} 🤸</strong>
                  <small>Động tác vận động</small>
                </div>
              )}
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

      {screen === 'security' && (
        <SecurityPanel
          user={user}
          onBack={() => setScreen('home')}
          onDeleted={() => {
            setUser(null);
            setProfiles([]);
            setActive(null);
            setProgress(null);
            setScreen('home');
          }}
        />
      )}

      <footer className="site-footer">
        MONSTER MATH 3D · Thế giới học tập vận động vui vẻ và an toàn cho trẻ em · Camera AI xử lý
        100% trên thiết bị, không ghi hình lên máy chủ.
      </footer>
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
              {gender === 'girl' ? '👧 Bé gái' : '👦 Bé trai'} · {selectedAvatar.title} · Lớp {grade}
            </span>
          </div>
        </div>
        <form
          className="panel editor-form"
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
            <span>Con là bé trai hay bé gái?</span>
            <div className="choose-grid gender-choices">
              {GENDERS.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  onClick={() => setGender(g.id)}
                  aria-pressed={gender === g.id}
                  className={'choose ' + (gender === g.id ? 'selected' : '')}
                >
                  <b>{g.icon}</b>
                  {g.name}
                </button>
              ))}
            </div>
            <small className="password-rule">
              Nhân vật 3D trong mọi trò chơi sẽ được tạo theo lựa chọn này.
            </small>
          </div>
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
            <span>📈 Tự điều chỉnh độ khó theo sức học của bé</span>
            <div className="choose-grid gender-choices">
              {[true, false].map((on) => (
                <button
                  type="button"
                  key={String(on)}
                  onClick={() => setAutoLevel(on)}
                  aria-pressed={autoLevel === on}
                  className={'choose ' + (autoLevel === on ? 'selected' : '')}
                >
                  {on ? '✅ Bật (khuyên dùng)' : 'Tắt — giữ nguyên độ khó'}
                </button>
              ))}
            </div>
            <small className="password-rule">
              Khi bật: làm tốt 2 trận liền (từ 80% đúng ngay) sẽ lên một mức, gặp khó 2 trận liền sẽ lùi
              một mức. Mức bắt đầu là độ khó chọn ở trên.
            </small>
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
          <div className="field">
            <span>⏱️ Giới hạn thời gian chơi mỗi ngày</span>
            <div className="choose-grid limit-choices">
              {DAILY_LIMITS.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setDailyLimitMin(m)}
                  aria-pressed={dailyLimitMin === m}
                  className={'choose ' + (dailyLimitMin === m ? 'selected' : '')}
                >
                  {m === 0 ? 'Không giới hạn' : m + ' phút'}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>💧 Nhắc bé nghỉ giải lao sau mỗi</span>
            <div className="choose-grid limit-choices">
              {BREAK_INTERVALS.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setBreakEveryMin(m)}
                  aria-pressed={breakEveryMin === m}
                  className={'choose ' + (breakEveryMin === m ? 'selected' : '')}
                >
                  {m === 0 ? 'Không nhắc' : m + ' phút'}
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
            <br />✓ Chương trình Lớp 1–5 · 4 môn học · hơn 24.000 câu hỏi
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
            <div className="demo-world-pills" aria-label="Chọn nhân vật chơi thử">
              {GENDERS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setDemoGender(g.id)}
                  aria-pressed={demoGender === g.id}
                  className={'demo-grade-pill' + (demoGender === g.id ? ' active' : '')}
                >
                  {g.icon} {g.name}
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

function SecurityPanel({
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

  const removeAccount = async (e: React.FormEvent) => {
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
        <span />
        <form className="panel editor-form danger-zone" onSubmit={(e) => void removeAccount(e)}>
          <h2>Xóa tài khoản & dữ liệu</h2>
          <p>
            Xóa email phụ huynh, tất cả hồ sơ của các bé, lịch sử học và kho báu khỏi máy chủ. Thao tác
            này không thể hoàn tác.
          </p>
          {deleteMessage && <div className="alert">{deleteMessage}</div>}
          <label className="field">
            <span>Nhập mật khẩu để xác nhận</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </label>
          <button className="btn btn-danger btn-wide" type="submit" disabled={busy || !deletePassword}>
            Xóa vĩnh viễn tài khoản
          </button>
        </form>
      </div>
    </main>
  );
}
