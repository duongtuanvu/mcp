import {movementSubject} from './game/movementMath.mjs';
import {FocusModeGate} from './components/FocusModeGate';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { account } from './api';
import type { AdventureMode, ParentUser, Profile, Progress, SessionStats } from './types';
import { isAdventureMode } from './game/adventure/adventureCatalog.mjs';
import { GRADES, SUBJECTS, effectiveLevel } from './game/rules.mjs';
import type { SessionResult } from './components/GameScreen';
import type { WorldZoneId } from './game/world-hub/CityHubScene';
import { useProgressionStore, type MoveEvents } from './progression/progressionStore';
import { sfx } from './game/soundEffects';
import { PlayGuard } from './components/PlayGuard';
import { ParentReport } from './components/ParentReport';
import { AuthScreen, type AuthMode } from './components/AuthScreen';
import { HomeScreen } from './components/HomeScreen';
import { ProfileEditor } from './components/ProfileEditor';
import { SecurityPanel } from './components/SecurityPanel';
import { BattleSummary, type AfterGame } from './components/BattleSummary';
import { Brand } from './components/Brand';
import { setProfileAvatarIndex } from './components/avatars';
import { MascotPicker } from './components/MascotPicker';
import { DEFAULT_MASCOT } from './game/character/mascots';
import { enqueueResult, flushResults } from './sync/resultQueue';
import {
  Banner,
  Button,
  IconChevronDown,
  IconCopy,
  IconInfo,
  IconKey,
  IconLogout,
  IconUser,
  Menu,
  Segmented,
  Sheet,
} from './ui';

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

const AdventureModeScreen = lazy(() => import('./components/AdventureModeScreen').then(m=>({default:m.AdventureModeScreen})));

type Screen =
  | AdventureMode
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

const TEMP_PROFILE: Profile = {
  id: 'demo',
  name: 'Nhà thám hiểm',
  grade: 3,
  difficulty: 'medium',
  subject: 0,
  gender: 'boy',
  avatar: DEFAULT_MASCOT,
  dailyLimitMin: 0,
  breakEveryMin: 15,
  autoLevel: true,
};

function niceError(error: unknown) {
  return error instanceof Error ? error.message : 'Có lỗi xảy ra, thử lại nhé.';
}

function BootScreen({ text }: { text: string }) {
  return (
    <div className="boot" role="status">
      <span className="brand-mark brand-mark-lg" aria-hidden="true">
        M
      </span>
      <span className="ui-loader" />
      <p>{text}</p>
    </div>
  );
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

  // A new screen starts at the top; the previous page's scroll position means nothing to it.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  /** Count body movements towards today's goal and announce a reached goal / new stickers. */
  const trackMoves = useCallback((moves: number): MoveEvents => {
    const events = useProgressionStore.getState().addMoves(moves);
    const parts: string[] = [];
    if (events.goalReached) parts.push(`Đạt mục tiêu vận động hôm nay! +${events.bonusCoins} xu`);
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

  const enterZoneMode = (zone: WorldZoneId | AdventureMode) => {
    if (zone === 'arena') setScreen('game');
    else setScreen(zone);
  };

  const saveWorldSession = useCallback(
    (stats: SessionStats) => {
      const playId = crypto.randomUUID();
      if (!active || useProgressionStore.getState().profileId !== active.id) return;
      useProgressionStore.getState().recordLearningSession(playId, stats);
      trackMoves(stats.moves);
      if (!active || demo) return;
      const difficulty =
        stats.mode === 'dance' && stats.subject===1
          ? active.difficulty
          : effectiveLevel(active, useProgressionStore.getState().data.levels, stats.subject);
      void saveSession(active.id, playId, { ...stats, difficulty });
    },
    [active, demo, saveSession, trackMoves]
  );

  const gameDone = useCallback(
    (value: SessionResult) => {
      const store = useProgressionStore.getState();
      const played = active ? effectiveLevel(active, store.data.levels, value.subject) : undefined;
      if (!active || store.profileId !== active.id) return;
      store.recordLearningSession(value.playId, value);
      store.addReward('arena', value.coins, 60);
      const events = trackMoves(value.moves);
      // Auto level: this battle may move the next one up or down a level.
      const level = active?.autoLevel
        ? store.recordBattle(value.subject, active.difficulty, value.correct, value.asked)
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

  const openEditor = (profile: Profile | null) => {
    setEditProfile(profile);
    setScreen('profile');
  };

  if (booting) return <BootScreen text="Đang khởi động…" />;

  // Every play screen for a child sits inside one PlayGuard, so the wake lock, the rest reminder
  // and the daily limit keep counting while the child moves between the city and the game modes.
  const playing =
    active &&
    (screen === 'hub' ||
      screen === 'tutorial' ||
      screen === 'builder' ||
      screen === 'dance' ||
      screen === 'driving' ||
      screen === 'game' || isAdventureMode(screen));
  if (playing && active) {
    // With auto level on, each mode plays at the level the child has earned in that subject.
    const arenaSubject=movementSubject(active.subject);
    const arenaProfile = { ...active, subject:arenaSubject, difficulty: effectiveLevel(active, levels, arenaSubject) };
    const mathProfile = { ...active, difficulty: effectiveLevel(active, levels, 0) };
    return (
      <PlayGuard profile={active} onExit={leavePlay} notice={toast}>
        <Suspense fallback={<BootScreen text="Đang tải thế giới 3D…" />}>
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
            <FocusModeGate profile={mathProfile} enabled={false} onBack={()=>setScreen('hub')}>{pool=><BuilderModeScreen profile={mathProfile} focusQuestions={pool} onBackToHub={()=>setScreen('hub')} onSaveSession={saveWorldSession}/>}</FocusModeGate>
          )}
          {screen === 'dance' && (
            <FocusModeGate profile={mathProfile} enabled={false} onBack={()=>setScreen('hub')}>{pool=><DanceModeScreen profile={mathProfile} focusQuestions={pool} onBackToHub={()=>setScreen('hub')} onSaveSession={saveWorldSession}/>}</FocusModeGate>
          )}
          {screen === 'driving' && (
            <FocusModeGate profile={mathProfile} enabled={false} onBack={()=>setScreen('hub')}>{pool=><DrivingModeScreen profile={mathProfile} focusQuestions={pool} onBackToHub={()=>setScreen('hub')} onSaveSession={saveWorldSession}/>}</FocusModeGate>
          )}
          {isAdventureMode(screen) && (
            <FocusModeGate key={screen} profile={mathProfile} enabled={false} onBack={()=>setScreen('hub')}>{pool=><AdventureModeScreen key={screen} mode={screen as AdventureMode} profile={mathProfile} focusQuestions={pool} onBackToHub={()=>setScreen('hub')} onSaveSession={saveWorldSession}/>}</FocusModeGate>
          )}
          {screen === 'game' && (
            <GameScreen profile={arenaProfile} onExit={() => setScreen('hub')} onDone={gameDone} />
          )}
        </Suspense>
      </PlayGuard>
    );
  }

  // Signed-out demo: the summary also lets the child set up the next trial battle.
  if (!user && screen === 'summary' && result && active)
    return (
      <div className="app-shell">
        <header className="app-bar">
          <div className="app-bar-inner">
            <Brand onClick={() => window.location.assign('/')} />
            <a href="/">Trang chủ</a>
          </div>
        </header>
        <BattleSummary
          heading="Con đã hoàn thành trận đấu!"
          text="Chọn nhân vật, lớp và môn học cho trận tiếp theo."
          result={result}
          afterGame={afterGame}
          primary={{ label: 'Chơi lại', onClick: () => openGame(demoProfile, true) }}
          secondary={{
            label: 'Đăng ký để lưu tiến độ',
            onClick: () => {
              setScreen('home');
              setResult(null);
            },
          }}
        >
          <div className="demo-picker">
            <MascotPicker compact value={demoProfile.avatar} onChange={(avatar) => setDemoProfile(prev => ({ ...prev, avatar }))} />
            <Segmented
              label="Lớp"
              value={demoProfile.grade}
              onChange={(grade) => setDemoProfile((prev) => ({ ...prev, grade }))}
              options={GRADES.map((g: number) => ({ value: g, label: String(g) }))}
            />
            <Segmented
              label="Môn học"
              wrap
              value={demoProfile.subject}
              onChange={(subject) => setDemoProfile((prev) => ({ ...prev, subject }))}
              options={SUBJECTS.filter((s:{id:number})=>s.id===0||s.id===2).map((s: { id: number; name: string }) => ({ value: s.id, label: s.name }))}
            />
          </div>
        </BattleSummary>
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
        demoAvatar={demoProfile.avatar}
        setDemoAvatar={(avatar) => setDemoProfile((prev) => ({ ...prev, avatar }))}
        onDemo={() => openGame(demoProfile, true)}
      />
    );

  return (
    <div className="app-shell">
      {recoveryCode && (
        <Sheet title="Lưu mã khôi phục" icon={<IconKey />} placement="center" className="recovery-dialog">
          <p>Nếu quên mật khẩu, mã này là cách khôi phục tài khoản. Mã chỉ được hiển thị một lần.</p>
          <code className="recovery-code">{recoveryCode}</code>
          <div className="recovery-actions">
            <Button
              variant="secondary"
              wide
              icon={<IconCopy size={20} />}
              onClick={() => void navigator.clipboard?.writeText(recoveryCode)}
            >
              Sao chép mã
            </Button>
            <Button wide onClick={() => setRecoveryCode('')}>
              Tôi đã lưu mã ở nơi an toàn
            </Button>
          </div>
        </Sheet>
      )}

      <header className="app-bar">
        <div className="app-bar-inner">
          <Brand
            onClick={() => {
              setError('');
              setScreen('home');
            }}
          />
          <a href="/">Trang chủ</a>
          <Menu
            label="Tài khoản phụ huynh"
            trigger={
              <>
                <IconUser size={20} />
                <span className="account-name">{user.email.split('@')[0]}</span>
                <IconChevronDown size={18} />
              </>
            }
            items={[
              { label: 'Tài khoản', icon: <IconUser size={20} />, onSelect: () => setScreen('security') },
              { label: 'Đăng xuất', icon: <IconLogout size={20} />, onSelect: () => void logout() },
            ]}
          />
        </div>
      </header>

      {error && (
        <div className="page-alert">
          <Banner tone="bad" icon={<IconInfo />} role="alert" onDismiss={() => setError('')}>
            {error}
          </Banner>
        </div>
      )}

      {screen === 'home' && (
        <HomeScreen
          profiles={profiles}
          onPlay={(p) => openGame(p)}
          onReport={(p) => void viewProgress(p)}
          onEdit={(p) => openEditor(p)}
          onAdd={() => openEditor(null)}
        />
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
          onEdit={() => openEditor(active)}
        />
      )}

      {screen === 'summary' && active && result && (
        <BattleSummary
          heading={`${result.stars >= 3 ? 'Siêu đỉnh' : result.stars === 2 ? 'Giỏi lắm' : 'Cố lên'}, ${active.name} ơi!`}
          text={
            result.stars >= 2
              ? 'Con đã hoàn thành thử thách tính nhẩm!'
              : 'Con đã kiên trì hoàn thành trận đấu. Cùng luyện tiếp nhé!'
          }
          result={result}
          afterGame={afterGame}
          primary={{ label: 'Tiếp tục', onClick: () => openGame(active, demo) }}
          secondary={{ label: 'Về trang chủ', onClick: () => setScreen('home') }}
        />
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

      <footer className="app-foot">Camera AI xử lý 100% trên thiết bị, không ghi hình lên máy chủ.</footer>
    </div>
  );
}
