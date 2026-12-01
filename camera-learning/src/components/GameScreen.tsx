import { useCallback, useEffect, useRef, useState } from 'react';
import type { Profile, Question, QuestionBank, SessionStats } from '../types';
import { dispatchGameCommand, mountGame } from '../game/MonsterScene';
import {
  bankKey,
  bankUrl,
  calculateRewards,
  chooseQuestions,
  shuffleOptions,
  subjectLang,
  validateBank,
  SUBJECTS,
  LEVELS,
} from '../game/rules.mjs';
import { hintFor, wrongFeedback } from '../learning/hints.mjs';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { sfx } from '../game/soundEffects';
import { speakQuestion, speechSupported, stopSpeaking } from '../game/speech';
import { ELEMENTAL_SKILLS, getWorldForGrade, type SkillId } from '../game/worlds';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useSettingsStore } from '../settings/settingsStore';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { CameraConsoleBar } from './CameraConsoleBar';

type Phase = 'loading' | 'question' | 'attack' | 'animating' | 'reward' | 'opening' | 'complete';

interface GameState {
  phase: Phase;
  index: number;
  questions: Question[];
  firstTryCorrect: number;
  misses: number;
  /** Wrong picks on the current question: 1 → strategy hint, 2+ → worked explanation. */
  missesCurrent: number;
  coins: number;
  bonusCoins: number;
  streak: number;
  feedback: string;
  selected: number | null;
  eliminated: number[];
  shieldActive: boolean;
  used5050: boolean;
  usedShield: boolean;
  usedHint: boolean;
  hintVisible: boolean;
  bossSpeech: string;
}

export interface SessionResult extends SessionStats {
  playId: string;
  stars: number;
}

const initial: GameState = {
  phase: 'loading',
  index: 0,
  questions: [],
  firstTryCorrect: 0,
  misses: 0,
  missesCurrent: 0,
  coins: 0,
  bonusCoins: 0,
  streak: 0,
  feedback: '',
  selected: null,
  eliminated: [],
  shieldActive: false,
  used5050: false,
  usedShield: false,
  usedHint: false,
  hintVisible: false,
  bossSpeech: '',
};

const GESTURE_TO_OPTION: Record<string, number> = {
  ANSWER_A: 0,
  ANSWER_B: 1,
  ANSWER_C: 2,
  ANSWER_D: 3,
};

const QUESTIONS_PER_BATTLE = 5;

export function GameScreen({
  profile,
  onExit,
  onDone,
}: {
  profile: Profile;
  onExit: () => void;
  onDone: (result: SessionResult) => void;
}) {
  const world = getWorldForGrade(profile.grade);
  const [state, setState] = useState<GameState>(initial);
  const [selectedSkill, setSelectedSkill] = useState<SkillId>('fire');
  const [tvMode, setTvMode] = useState(false);
  const [muted, setMuted] = useState(() => sfx.muted);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const speakOn = useSettingsStore((s) => s.speakQuestions);
  const toggleSpeak = useSettingsStore((s) => s.toggleSpeak);
  const selectedOutfit = useProgressionStore((s) => s.data.selectedOutfit);
  const outfit = OUTFIT_CATALOG.find((o) => o.id === selectedOutfit) || OUTFIT_CATALOG[0];

  const stageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const skillRef = useRef<SkillId>(selectedSkill);
  skillRef.current = selectedSkill;
  const questionStartRef = useRef<number>(Date.now());
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const startAt = useRef(Date.now());
  const playId = useRef(crypto.randomUUID());
  const handled = useRef(false);
  const movesRef = useRef(0);
  const missedIdsRef = useRef<Set<number>>(new Set());
  const reviewIdsRef = useRef<Set<number>>(new Set());
  const key = bankKey(profile.grade, profile.difficulty, profile.subject);
  const lang = subjectLang(profile.subject);

  const timer = (fn: () => void, delay: number) => {
    timersRef.current.push(setTimeout(fn, delay));
  };

  useEffect(() => {
    if (!stageRef.current) return;
    return mountGame(stageRef.current, {
      grade: profile.grade,
      gender: profile.gender,
      suitColor: outfit.suitColor,
      capeColor: outfit.capeColor,
    });
  }, [profile.grade, profile.gender, outfit.suitColor, outfit.capeColor]);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      try {
        setLoadError('');
        const response = await fetch(bankUrl(profile.grade, profile.difficulty, profile.subject), {
          signal: controller.signal,
        });
        if (!response.ok) throw Error('Không tải được câu hỏi. Hãy thử lại khi có mạng.');
        const bank = (await response.json()) as QuestionBank;
        const all = validateBank(bank, profile.grade, profile.difficulty, profile.subject);
        const { reviewQueue, recentIds } = useProgressionStore.getState().data;
        const review = reviewQueue[key] || [];
        const questions = (
          chooseQuestions(all, QUESTIONS_PER_BATTLE, Math.random, {
            reviewIds: review,
            avoidIds: recentIds[key] || [],
          }) as Question[]
        ).map((q) => shuffleOptions(q) as Question);
        if (controller.signal.aborted) return;
        reviewIdsRef.current = new Set(review);
        missedIdsRef.current = new Set();
        questionStartRef.current = Date.now();
        setState({ ...initial, questions, phase: 'question', bossSpeech: world.storyIntro });
        dispatchGameCommand('READY');
      } catch (error) {
        if (!controller.signal.aborted)
          setLoadError(
            error instanceof TypeError
              ? 'Không có kết nối mạng. Hãy kiểm tra Wi-Fi rồi thử lại.'
              : error instanceof Error
                ? error.message
                : 'Không tải được câu hỏi'
          );
      }
    };
    void run();
    return () => controller.abort();
  }, [profile.grade, profile.difficulty, profile.subject, world.storyIntro, key, reloadKey]);

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout);
      stopSpeaking();
    },
    []
  );

  const q = state.questions[state.index];

  // Read every new question aloud (question, then A–D). Young readers cannot manage it from TV distance.
  useEffect(() => {
    if (state.phase !== 'question' || !q || !speakOn) return;
    speakQuestion(q.text, q.options, lang);
    return stopSpeaking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index, state.phase === 'question', speakOn, lang, q?.text]);

  const usePower5050 = () => {
    const s = stateRef.current;
    const question = s.questions[s.index];
    if (s.phase !== 'question' || s.used5050 || !question) return;
    const wrong = [0, 1, 2, 3].filter((i) => i !== question.correct && !s.eliminated.includes(i));
    // Remove two wrong answers at random — never in a predictable order.
    wrong.sort(() => Math.random() - 0.5);
    const remove = wrong.slice(0, Math.max(0, wrong.length - 1));
    sfx.playPop();
    setState((prev) => ({
      ...prev,
      used5050: true,
      eliminated: [...prev.eliminated, ...remove.slice(0, 2)],
      bossSpeech: 'Ái! Bạn nhỏ dùng phép 50/50 loại bỏ đáp án sai rồi! 🔮',
    }));
  };

  const usePowerShield = () => {
    const s = stateRef.current;
    if (s.phase !== 'question' || s.usedShield) return;
    sfx.playPop();
    dispatchGameCommand('SHIELD_ON');
    setState((prev) => ({
      ...prev,
      usedShield: true,
      shieldActive: true,
      bossSpeech: 'Khiên Phép Thuật đã bật! Chuỗi Combo của con được bảo vệ! 🛡️',
    }));
  };

  const usePowerHint = () => {
    const s = stateRef.current;
    if (s.phase !== 'question' || s.usedHint || !s.questions[s.index]) return;
    sfx.playPop();
    setState((prev) => ({
      ...prev,
      usedHint: true,
      hintVisible: true,
      bossSpeech: 'Tinh Linh Sao đã thì thầm gợi ý cho con kìa! ✨',
    }));
  };

  const answer = useCallback(
    (choice: number) => {
      const s = stateRef.current;
      const question = s.questions[s.index];
      if (s.phase !== 'question' || !question) return;
      if (s.eliminated.includes(choice)) return;
      const topic = 's' + profile.subject + ':' + (question.category || 'general');
      const firstAttempt = s.missesCurrent === 0;

      if (choice !== question.correct) {
        sfx.playWrong();
        stopSpeaking();
        const shieldSaved = s.shieldActive;
        dispatchGameCommand(shieldSaved ? 'SHIELD_BREAK' : 'WRONG');
        if (firstAttempt) {
          useProgressionStore.getState().recordAttempt(topic, false);
          if (Number.isInteger(question.id)) missedIdsRef.current.add(question.id as number);
        }
        const taunt = world.bossTaunts[(s.misses + s.index) % world.bossTaunts.length];
        setState((prev) =>
          prev.phase === 'question'
            ? {
                ...prev,
                misses: prev.misses + 1,
                missesCurrent: prev.missesCurrent + 1,
                streak: shieldSaved ? prev.streak : 0,
                shieldActive: false,
                selected: choice,
                // A wrong pick is crossed out, so guessing through A-B-C-D is visible and finite.
                eliminated: [...prev.eliminated, choice],
                bossSpeech: shieldSaved
                  ? '🛡️ Khiên Phép Thuật đã đỡ đòn giúp con! Giữ nguyên Combo!'
                  : taunt,
                feedback: wrongFeedback(question, prev.missesCurrent + 1),
              }
            : prev
        );
        return;
      }

      sfx.playCorrect();
      stopSpeaking();
      dispatchGameCommand('CORRECT');
      if (firstAttempt) useProgressionStore.getState().recordAttempt(topic, true);
      const fastAnswer = firstAttempt && Date.now() - questionStartRef.current <= 12000;
      const speedBonus = fastAnswer ? 5 : 0;
      const nextStreak = firstAttempt ? s.streak + 1 : 1;
      const comboBonus = nextStreak >= 2 ? 5 : 0;
      const baseCoins = firstAttempt ? 20 : 10;
      setState((prev) =>
        prev.phase === 'question'
          ? {
              ...prev,
              phase: 'attack',
              selected: choice,
              firstTryCorrect: prev.firstTryCorrect + (firstAttempt ? 1 : 0),
              coins: prev.coins + baseCoins + speedBonus + comboBonus,
              bonusCoins: prev.bonusCoins + speedBonus + comboBonus,
              streak: nextStreak,
              bossSpeech:
                nextStreak >= 2
                  ? `💥 COMBO x${nextStreak}! Tuyệt chiêu đã nâng cấp SIÊU CẤP!`
                  : fastAnswer
                    ? '⚡ Trả lời siêu tốc (+5 xu)! Mau tung tuyệt chiêu!'
                    : 'Chính xác rồi! Chọn tuyệt chiêu và đấm ra trước nào! 🥊',
              feedback:
                'Chính xác! ' +
                question.explanation +
                (fastAnswer ? ' ⚡ Siêu tốc +5 xu!' : '') +
                (comboBonus ? ` 🔥 Combo x${nextStreak} +5 xu!` : ''),
            }
          : prev
      );
    },
    [world.bossTaunts, profile.subject]
  );

  const attack = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'attack') return;
    sfx.playAttack();
    const isSuper = s.streak >= 2;
    const activeSkill =
      ELEMENTAL_SKILLS.find((sk) => sk.id === skillRef.current) || ELEMENTAL_SKILLS[0];
    dispatchGameCommand('ATTACK', { skill: activeSkill.id, superCombo: isSuper });
    const remainingAfterHit = s.questions.length - 1 - s.index;
    const hurtLine =
      remainingAfterHit === 1
        ? world.bossLastHpLine
        : world.bossHurtLines[s.index % world.bossHurtLines.length];

    setState((prev) =>
      prev.phase === 'attack'
        ? {
            ...prev,
            phase: 'animating',
            bossSpeech: hurtLine,
            feedback: isSuper
              ? `💥 SIÊU ${activeSkill.name.toUpperCase()} TRÚNG ĐÍCH!`
              : `${activeSkill.icon} ${activeSkill.name} trúng quái vật!`,
          }
        : prev
    );
    timer(() => {
      questionStartRef.current = Date.now();
      setState((prev) => {
        if (prev.phase !== 'animating') return prev;
        if (prev.index === prev.questions.length - 1)
          return {
            ...prev,
            phase: 'reward',
            bossSpeech: '🏆 Rương kho báu đã xuất hiện! Giơ 2 tay mở ngay nào!',
            feedback: `${world.bossName} đã bị đánh bại! Giơ cả hai tay để mở rương kho báu 3D!`,
          };
        return {
          ...prev,
          phase: 'question',
          index: prev.index + 1,
          missesCurrent: 0,
          selected: null,
          eliminated: [],
          hintVisible: false,
          feedback: '',
        };
      });
    }, 1150);
  }, [world.bossHurtLines, world.bossLastHpLine, world.bossName]);

  const openChest = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'reward') return;
    sfx.playChest();
    dispatchGameCommand('CHEST');
    setState((prev) =>
      prev.phase === 'reward'
        ? {
            ...prev,
            phase: 'opening',
            bossSpeech: '✨ Mưa vàng 3D đang tuôn trào! Tuyệt vời quá!',
            feedback: 'Rương kho báu thần kỳ đang mở… ✨',
          }
        : prev
    );
    timer(() => {
      if (handled.current) return;
      handled.current = true;
      const current = stateRef.current;
      // Same formula the HUD used during play: base coins + speed/combo bonuses.
      const rewards = calculateRewards(
        current.firstTryCorrect,
        current.questions.length,
        current.misses,
        current.bonusCoins
      );
      const asked = current.questions
        .map((item) => item.id)
        .filter((id): id is number => Number.isInteger(id));
      const missed = [...missedIdsRef.current];
      const mastered = asked.filter(
        (id) => reviewIdsRef.current.has(id) && !missedIdsRef.current.has(id)
      );
      useProgressionStore.getState().recordQuestions(key, asked, missed, mastered);
      setState((prev) => ({ ...prev, phase: 'complete' }));
      onDone({
        playId: playId.current,
        mode: 'arena',
        subject: profile.subject,
        correct: current.firstTryCorrect,
        asked: current.questions.length,
        mistakes: current.misses,
        coins: rewards.coins,
        moves: movesRef.current,
        durationMs: Math.min(3600000, Date.now() - startAt.current),
        stars: rewards.stars,
      });
    }, 1550);
  }, [onDone, key, profile.subject]);

  const handleGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        // Whole-body answers are real movement; finger counting is not.
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
        answer(GESTURE_TO_OPTION[type]);
      } else if (type === 'PUNCH') {
        if (stateRef.current.phase === 'attack') movesRef.current += 1;
        attack();
      } else if (type === 'OPEN_CHEST') {
        if (stateRef.current.phase === 'reward') movesRef.current += 1;
        openChest();
      }
    },
    [answer, attack, openChest]
  );

  const camera = useCameraGestures(handleGesture, state.phase, { resetKey: state.index });
  const subject = SUBJECTS.find((s: { id: number }) => s.id === profile.subject);
  const difficulty = LEVELS.find((l: { id: string }) => l.id === profile.difficulty);
  const totalQuestions = state.questions.length || QUESTIONS_PER_BATTLE;
  const monsterHpLeft =
    state.phase === 'reward' || state.phase === 'opening' || state.phase === 'complete'
      ? 0
      : Math.max(0, totalQuestions - state.index - (state.phase === 'animating' ? 1 : 0));
  const progress = state.questions.length
    ? ((totalQuestions - monsterHpLeft) / totalQuestions) * 100
    : 0;
  const isReview = Boolean(q && Number.isInteger(q.id) && reviewIdsRef.current.has(q.id as number));

  const toggleSound = () => {
    setMuted(sfx.toggleMute());
  };

  const toggleTvMode = async () => {
    sfx.playPop();
    const orientation = (
      window.screen as Screen & {
        orientation?: { lock?: (mode: string) => Promise<void>; unlock?: () => void };
      }
    )?.orientation;
    if (tvMode) {
      try {
        orientation?.unlock?.();
      } catch {
        /* ignore */
      }
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          /* fallback to CSS */
        }
      }
      setTvMode(false);
      return;
    }
    window.scrollTo(0, 0);
    setTvMode(true);
    const fsTarget = pageRef.current || viewportRef.current;
    if (document.fullscreenEnabled && fsTarget?.requestFullscreen) {
      try {
        await fsTarget.requestFullscreen();
      } catch {
        /* CSS fallback */
      }
    }
    try {
      await orientation?.lock?.('landscape');
    } catch {
      /* CSS portrait auto-rotate fallback handles devices without orientation lock */
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        try {
          (window.screen?.orientation as { unlock?: () => void })?.unlock?.();
        } catch {
          /* ignore */
        }
        setTvMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('monster-tv-active', tvMode);
    document.documentElement.classList.toggle('monster-tv-active', tvMode);
    if (!tvMode) {
      return () => {
        document.body.classList.remove('monster-tv-active');
        document.documentElement.classList.remove('monster-tv-active');
      };
    }
    const resetViewportScroll = () => {
      window.scrollTo(0, 0);
    };
    resetViewportScroll();
    window.addEventListener('resize', resetViewportScroll);
    window.addEventListener('orientationchange', resetViewportScroll);
    return () => {
      window.removeEventListener('resize', resetViewportScroll);
      window.removeEventListener('orientationchange', resetViewportScroll);
      document.body.classList.remove('monster-tv-active');
      document.documentElement.classList.remove('monster-tv-active');
    };
  }, [tvMode]);

  const confirmExit = () => {
    const midBattle = state.phase !== 'loading' && state.phase !== 'complete';
    if (!midBattle || window.confirm('Thoát trận đấu? Tiến độ trận này chưa được lưu.')) onExit();
  };

  return (
    <main ref={pageRef} className={'game-page' + (tvMode ? ' tv-mode' : '')}>
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={confirmExit} aria-label="Thoát trận đấu" title="Quay lại">
            ←
          </button>
          <span className="mark">M</span>
          <strong>
            {world.worldEmoji} {world.worldName}
          </strong>
          <span className="muted mobile-hide">/ 🦸 {profile.name}</span>
        </div>
        <div className="toolbar-right">
          {speechSupported() && (
            <button
              type="button"
              className="sound-pill"
              onClick={() => {
                if (!toggleSpeak()) stopSpeaking();
              }}
              aria-pressed={speakOn}
              title="Tự động đọc to câu hỏi và các đáp án"
            >
              {speakOn ? '🗣 Đọc câu hỏi: Bật' : '🤐 Đọc câu hỏi: Tắt'}
            </button>
          )}
          <button
            type="button"
            className="sound-pill"
            onClick={toggleSound}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {muted ? '🔇 Tắt tiếng' : '🔊 Âm thanh'}
          </button>
          <span className="camera-pill" role="status">
            <span className={'signal ' + (camera.cameraActive ? 'online' : '')} />{' '}
            {camera.status === 'ready'
              ? 'AI sẵn sàng · ' + camera.fps + ' FPS'
              : camera.cameraActive
                ? 'Camera đã bật · AI đang tải'
                : camera.status === 'requesting'
                  ? 'Đang xin quyền camera'
                  : camera.status === 'error'
                    ? 'Lỗi nhận diện'
                    : 'Camera chưa bật'}
          </span>
        </div>
      </div>

      <section ref={viewportRef} className="game-viewport" aria-label="Màn hình trò chơi 3D">
        <button
          type="button"
          className="game-fullscreen-button"
          onClick={() => void toggleTvMode()}
          aria-label={tvMode ? 'Thoát toàn màn hình' : 'Toàn màn hình game và câu hỏi'}
          title={tvMode ? 'Thu nhỏ' : 'Toàn màn hình'}
        >
          {tvMode ? '⤢' : '⛶'}
        </button>

        <div className="phaser-stage" ref={stageRef} />

        <div className="game-hud">
          <span className="hud-chip">
            {world.worldEmoji} {subject?.name} · Lớp {profile.grade}
          </span>
          <span className="hud-chip boss-hp-chip" aria-label={'Máu quái vật còn ' + monsterHpLeft}>
            {world.bossEmoji} {world.bossName.split(' ').slice(0, 2).join(' ')}:{' '}
            {monsterHpLeft > 0
              ? Array.from({ length: totalQuestions }, (_, i) => (
                  <span key={i} className={i < monsterHpLeft ? 'hp-heart active' : 'hp-heart lost'}>
                    ❤️
                  </span>
                ))
              : '💫 HẠ GỤC!'}
          </span>
          <span className="hud-chip gold">
            💰 {state.coins} xu {state.streak >= 2 ? `· 🔥x${state.streak}` : ''}
          </span>
          <span className="hud-chip">
            ⚔ Ải {Math.min(state.index + 1, totalQuestions)}/{totalQuestions}
          </span>
        </div>

        <div className="game-progress">
          <div style={{ width: progress + '%' }} />
        </div>

        {state.bossSpeech && state.phase !== 'loading' && state.phase !== 'complete' && (
          <div className="boss-speech-bubble" role="status">
            <span className="speech-avatar">{world.bossEmoji}</span>
            <span className="speech-text">{state.bossSpeech}</span>
          </div>
        )}

        {q && state.phase !== 'loading' && state.phase !== 'complete' && (
          <div className={'question-card phase-' + state.phase}>
            <div className="question-top">
              <span className="badge-difficulty">
                {difficulty?.icon} {difficulty?.name}
                {isReview ? ' · 🔁 Ôn lại' : ''}
                {state.shieldActive ? ' · 🛡️ Đang có Khiên' : ''}
              </span>

              {state.phase === 'question' ? (
                <div className="powerup-bar" aria-label="Trợ giúp phép thuật">
                  {speechSupported() && (
                    <button
                      type="button"
                      className="power-chip"
                      onClick={() => speakQuestion(q.text, q.options, lang)}
                      title="Đọc lại câu hỏi"
                    >
                      🔊 Nghe lại
                    </button>
                  )}
                  <button
                    type="button"
                    className={'power-chip' + (state.used5050 ? ' used' : '')}
                    disabled={state.used5050}
                    onClick={usePower5050}
                    title="Loại bỏ 2 đáp án sai (1 lần/trận)"
                  >
                    🔮 50/50
                  </button>
                  <button
                    type="button"
                    className={
                      'power-chip' +
                      (state.shieldActive ? ' active-shield' : state.usedShield ? ' used' : '')
                    }
                    disabled={state.usedShield}
                    onClick={usePowerShield}
                    title="Bảo vệ chuỗi Combo nếu chọn nhầm (1 lần/trận)"
                  >
                    🛡️ Khiên
                  </button>
                  <button
                    type="button"
                    className={'power-chip' + (state.usedHint ? ' used' : '')}
                    disabled={state.usedHint}
                    onClick={usePowerHint}
                    title="Xem gợi ý cách làm từ Tinh Linh Sao (1 lần/trận)"
                  >
                    💡 Gợi ý
                  </button>
                </div>
              ) : (
                <span className="badge-phase">
                  {state.phase === 'attack'
                    ? state.streak >= 2
                      ? `💥 SIÊU COMBO x${state.streak} ĐÃ SẴN SÀNG!`
                      : '🥊 TỚI LƯỢT TUNG TUYỆT CHIÊU!'
                    : state.phase === 'reward'
                      ? '🎁 MỞ KHO BÁU CHIẾN THẮNG!'
                      : '✨ ĐANG THI TRIỂN PHÉP THUẬT…'}
                </span>
              )}
            </div>

            {state.phase === 'question' ? (
              <>
                {q.context && <span className="question-context">📍 {q.context}</span>}
                <h2>{q.text}</h2>
                {state.hintVisible && (
                  <div className="star-hint-banner">
                    ⭐ <strong>Tinh Linh Sao gợi ý:</strong> {hintFor(q)}
                  </div>
                )}
                <CameraAnswerGrid
                  options={q.options}
                  camera={camera}
                  theme="arena"
                  wrongChoice={state.selected}
                  eliminated={state.eliminated}
                  onSelect={answer}
                />
              </>
            ) : (
              <div className="action-prompt">
                <div className="action-emoji">
                  {state.phase === 'attack'
                    ? ELEMENTAL_SKILLS.find((s) => s.id === selectedSkill)?.icon || '🥊'
                    : state.phase === 'reward'
                      ? '🎁'
                      : state.phase === 'opening'
                        ? '✨'
                        : '⚡'}
                </div>
                <div className="action-copy">
                  <h2>
                    {state.phase === 'attack'
                      ? state.streak >= 2
                        ? 'Đấm mạnh ra trước để tung SIÊU TUYỆT CHIÊU!'
                        : 'Đấm mạnh ra phía trước để bắn chưởng 3D!'
                      : state.phase === 'reward'
                        ? 'Giơ cao cả hai tay để mở rương kho báu!'
                        : state.feedback}
                  </h2>
                  {state.phase === 'attack' && state.feedback && (
                    <p className="action-explain">✅ {state.feedback}</p>
                  )}
                  {state.phase === 'attack' && (
                    <div className="skill-picker" role="radiogroup" aria-label="Chọn hệ tuyệt chiêu">
                      {ELEMENTAL_SKILLS.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          className={'skill-pill' + (selectedSkill === sk.id ? ' selected' : '')}
                          onClick={() => {
                            sfx.playPop();
                            setSelectedSkill(sk.id);
                          }}
                        >
                          {sk.icon} {sk.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {state.phase === 'attack' && (
                  <button className="btn btn-gold btn-3d-pulse" onClick={attack}>
                    {state.streak >= 2 ? '💥 SIÊU CHƯỞNG!' : '⚡ TUNG CHƯỞNG'}
                  </button>
                )}
                {state.phase === 'reward' && (
                  <button className="btn btn-gold btn-3d-pulse" onClick={openChest}>
                    🎁 MỞ RƯƠNG (chạm)
                  </button>
                )}
              </div>
            )}

            {state.feedback && state.phase === 'question' && (
              <div className="question-hint" role="status">
                {state.feedback}
              </div>
            )}
          </div>
        )}

        {state.phase === 'loading' && !loadError && (
          <div className="game-loading">
            <div className="loader" />
            <strong>
              Đang mở cổng {world.worldEmoji} {world.worldName}…
            </strong>
          </div>
        )}
        {loadError && (
          <div className="game-loading">
            <h2>Không tải được câu hỏi</h2>
            <p>{loadError}</p>
            <div className="guard-actions">
              <button className="btn btn-primary" onClick={() => setReloadKey((n) => n + 1)}>
                ↻ Thử lại
              </button>
              <button className="btn btn-soft" onClick={onExit}>
                Quay lại
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="tv-rotate-guide" role="status">
        <span className="tv-rotate-emoji" aria-hidden="true">
          📱
        </span>
        <h2>Xoay ngang iPhone để chiếu TV</h2>
        <p>
          Hãy tắt Khóa hướng dọc trong Trung tâm điều khiển, sau đó xoay ngang iPhone. Camera vẫn
          hoạt động.
        </p>
        <button type="button" className="btn btn-soft" onClick={() => void toggleTvMode()}>
          ← Quay lại điều khiển
        </button>
      </div>

      <CameraConsoleBar
        camera={camera}
        phase={state.phase}
        onExit={confirmExit}
        onExitLabel="Kết thúc"
        extraButton={
          <button
            type="button"
            className="btn btn-tv-enter"
            onClick={() => void toggleTvMode()}
            aria-label="Chiếu game và câu hỏi toàn màn hình lên TV"
          >
            📺 Chế độ TV
          </button>
        }
      />
      <p className="game-note">
        {camera.answerMode === 'body'
          ? '🙋 Tay trái = A · 🙋‍♀️ Tay phải = B · 🙌 Hai tay = C · 🙅 Bắt chéo = D.'
          : '☝️ 1 ngón = A · ✌️ 2 ngón = B · 🤟 3 ngón = C · 🖖 4 ngón = D.'}{' '}
        Chọn tuyệt chiêu 🔥❄️⚡, dùng trợ giúp 🔮🛡️💡 và đấm để đánh bại {world.bossName}!
      </p>
    </main>
  );
}
