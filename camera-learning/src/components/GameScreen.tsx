import {isPlayPaused,isTooClose} from '../settings/playPause';
import {generateMovementQuestions} from '../game/movementMath.mjs';
import {groupQuestionResults} from '../game/focus.mjs';
import {questionIdentity} from '../game/rules.mjs';
import './focus.css';
import { avatarIndexOf } from './avatars';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Profile, Question, SessionStats } from '../types';
import { dispatchGameCommand, mountGame } from '../game/MonsterScene';
import {
  bankKey,
  answerCoins,
  calculateRewards,
  correctAnswerFeedback,
  isFastAnswer,
  subjectLang,
} from '../game/rules.mjs';
import { hintFor, wrongFeedback } from '../learning/hints.mjs';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { sfx } from '../game/soundEffects';
import { speakQuestion, stopSpeaking } from '../game/speech';
import { ELEMENTAL_SKILLS, getWorldForGrade } from '../game/worlds';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useSettingsStore } from '../settings/settingsStore';
import {
  Button,
  Chip,
  IconBolt,
  IconBulb,
  IconButton,
  IconChest,
  IconFiftyFifty,
  IconFlame,
  IconMonster,
  IconPin,
  IconRefresh,
} from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet, QuestionSheet } from './play/QuestionSheet';

type Phase = 'loading' | 'question' | 'attack' | 'animating' | 'reward' | 'opening' | 'complete';

interface GameState {
  phase: Phase;
  index: number;
  questions: Question[];
  firstTryCorrect: number;
  secondTryCorrect: number;
  misses: number;
  /** Wrong picks on the current question: 1 → strategy hint, 2+ → worked explanation. */
  missesCurrent: number;
  timedOut:number;
  coins: number;
  bonusCoins: number;
  streak: number;
  feedback: string;
  selected: number | null;
  eliminated: number[];
  used5050: boolean;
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
  secondTryCorrect: 0,
  misses: 0,
  missesCurrent: 0,
  timedOut:0,
  coins: 0,
  bonusCoins: 0,
  streak: 0,
  feedback: '',
  selected: null,
  eliminated: [],
  used5050: false,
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

/** The elemental skill is no longer picked by hand: it rotates with the question (fire, ice, thunder…). */
const skillForQuestion = (index: number) => ELEMENTAL_SKILLS[index % ELEMENTAL_SKILLS.length];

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
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const speakOn = useSettingsStore((s) => s.speakQuestions);
  const walletCoins = useProgressionStore((s) => s.data.coins);
  const selectedOutfit = useProgressionStore((s) => s.data.selectedOutfit);
  const outfit = OUTFIT_CATALOG.find((o) => o.id === selectedOutfit) || OUTFIT_CATALOG[0];

  const stageRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const questionClockRef = useRef<{ shownAt: number; startedAt: number | null } | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const startAt = useRef(Date.now());
  const playId = useRef(crypto.randomUUID());
  const handled = useRef(false);
  const movesRef = useRef(0);
  const missedIdsRef = useRef<Set<string>>(new Set());
  const reviewIdsRef = useRef<Set<string>>(new Set());
  const todayFocus='Tính nhẩm';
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
      avatar: avatarIndexOf(profile),
      suitColor: outfit.suitColor,
      capeColor: outfit.capeColor,
    });
  }, [profile.grade, profile.gender, profile.avatar, profile.id, profile.name, outfit.suitColor, outfit.capeColor]);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      try {
        setLoadError('');
        const questions=generateMovementQuestions(profile.grade,QUESTIONS_PER_BATTLE,Math.random,profile.subject) as Question[];
        if(controller.signal.aborted)return;
        reviewIdsRef.current=new Set();missedIdsRef.current=new Set();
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
  const [speechFailed,setSpeechFailed]=useState(false);
  const [readingQuestion,setReadingQuestion]=useState(false);

  // Start a fresh clock only for a new question, not for a replay or a settings toggle.
  useLayoutEffect(() => {
    if (state.phase !== 'question' || !q) return;
    setSpeechFailed(false);
    const shownAt = performance.now();
    const autoRead = useSettingsStore.getState().speakQuestions;
    const clock = { shownAt, startedAt: autoRead ? null : shownAt };
    questionClockRef.current = clock;
    setReadingQuestion(autoRead);
    let voiceLimit:ReturnType<typeof setTimeout>|undefined;
    if (autoRead) {
      voiceLimit=setTimeout(()=>{if(questionClockRef.current===clock&&clock.startedAt===null){clock.startedAt=performance.now();setReadingQuestion(false);stopSpeaking();}},4000);
      speakQuestion(q.text, q.options, lang, (result) => {
        if(questionClockRef.current===clock&&(result==='error'||result==='unavailable'))setSpeechFailed(true);
        if (questionClockRef.current !== clock || clock.startedAt !== null) return;
        clearTimeout(voiceLimit);setReadingQuestion(false);
        clock.startedAt = performance.now();
      },q.speech);
    }
    return () => {
      clearTimeout(voiceLimit);
      if (questionClockRef.current === clock) questionClockRef.current = null;
      stopSpeaking();
    };
  }, [q, state.phase, lang]);

  useEffect(() => {
    if (!speakOn) stopSpeaking();
  }, [speakOn]);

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
      bossSpeech: 'Ái! Bạn nhỏ dùng phép 50/50 loại bỏ đáp án sai rồi!',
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
      bossSpeech: 'Tinh Linh Sao đã thì thầm gợi ý cho con kìa!',
    }));
  };

  const finishBattle=useCallback(()=>{
      if (handled.current) return;
      handled.current = true;
      const current = stateRef.current;
      // Same formula the HUD used during play: base coins + speed/combo bonuses.
      const rewards = calculateRewards(
        current.firstTryCorrect,
        current.secondTryCorrect,
        current.misses,
        current.bonusCoins
      );
      const groups=groupQuestionResults(current.questions,missedIdsRef.current,reviewIdsRef.current);
      for(const row of groups)useProgressionStore.getState().recordQuestions(row.key,row.asked,row.missed,row.mastered);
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
  },[onDone,profile.subject]);

  const answer = useCallback(
    (choice: number,expected?:number) => {
      const s = stateRef.current;
      const question = s.questions[s.index];
      if (isPlayPaused()||isTooClose()||s.phase !== 'question' || !question || (expected!==undefined&&expected!==s.index)) return;
      if (s.eliminated.includes(choice)) return;
      const topic = 's' + profile.subject + ':' + (question.topic || question.category || 'general');
      const firstAttempt = s.missesCurrent === 0;
      if(choice===-1){
        if(firstAttempt)useProgressionStore.getState().recordAttempt(topic,false);
        const last=s.index===s.questions.length-1;
        const next:GameState={...s,timedOut:s.timedOut+1,misses:s.misses+1,streak:0,phase:last?'complete':'question',index:last?s.index:s.index+1,missesCurrent:0,selected:null,eliminated:[],hintVisible:false,feedback:'Hết giờ! '+question.explanation,bossSpeech:'Không sao, tiếp tục nhé!'};
        stateRef.current=next;setState(next);stopSpeaking();sfx.playWrong();
        if(last)finishBattle();
        return;
      }

      if (choice !== question.correct) {
        const next: GameState = {
          ...s,
          misses: s.misses + 1,
          missesCurrent: s.missesCurrent + 1,
          streak: 0,
          selected: choice,
          eliminated: [...s.eliminated, choice],
          bossSpeech: world.bossTaunts[(s.misses + s.index) % world.bossTaunts.length],
          feedback: wrongFeedback(question, s.missesCurrent + 1),
        };
        // Lock the attempt synchronously: touch and camera can answer in the same render tick.
        stateRef.current = next;
        setState(next);
        sfx.playWrong();
        stopSpeaking();
        dispatchGameCommand('WRONG');
        if (firstAttempt) {
          useProgressionStore.getState().recordAttempt(topic, false);
          const id=questionIdentity(question);if(id)missedIdsRef.current.add(id);
        }
        return;
      }

      const clock = questionClockRef.current;
      // Answering correctly before the initial reading finishes is allowed (elapsed = 0).
      const elapsed = !clock ? Infinity : clock.startedAt === null ? 0 : performance.now() - clock.startedAt;
      const fastAnswer = elapsed<=4000&&isFastAnswer(profile.grade, s.missesCurrent, elapsed);
      const speedBonus = fastAnswer ? 5 : 0;
      const nextStreak = firstAttempt ? s.streak + 1 : 0;
      const comboBonus = nextStreak >= 2 ? 5 : 0;
      const baseCoins = answerCoins(s.missesCurrent);
      const next: GameState = {
        ...s,
        phase: 'attack',
        selected: choice,
        firstTryCorrect: s.firstTryCorrect + (firstAttempt ? 1 : 0),
        secondTryCorrect: s.secondTryCorrect + (s.missesCurrent === 1 ? 1 : 0),
        coins: s.coins + baseCoins + speedBonus + comboBonus,
        bonusCoins: s.bonusCoins + speedBonus + comboBonus,
        streak: nextStreak,
        bossSpeech:
          nextStreak >= 2
            ? `Combo x${nextStreak}! Tuyệt chiêu đã nâng cấp siêu cấp!`
            : fastAnswer
              ? 'Trả lời siêu tốc (+5 xu)! Mau tung tuyệt chiêu!'
              : firstAttempt
                ? 'Chính xác rồi! Đấm ra trước để tung tuyệt chiêu nào!'
                : 'Đúng rồi! Cùng tung tuyệt chiêu nào!',
        feedback:
          correctAnswerFeedback(s.missesCurrent) +
          question.explanation +
          (fastAnswer ? ' Siêu tốc +5 xu!' : '') +
          (comboBonus ? ` Combo x${nextStreak} +5 xu!` : ''),
      };
      stateRef.current = next;
      setState(next);
      sfx.playCorrect();
      stopSpeaking();
      dispatchGameCommand('CORRECT');
      if (firstAttempt) useProgressionStore.getState().recordAttempt(topic, true);
    },
    [world.bossTaunts, profile.subject, profile.grade,finishBattle]
  );

  const attack = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'attack') return;
    stateRef.current={...s,phase:'animating'};
    sfx.playAttack();
    const isSuper = s.streak >= 2;
    const activeSkill = skillForQuestion(s.index);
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
              ? `Siêu ${activeSkill.name} trúng đích!`
              : `${activeSkill.name} trúng quái vật!`,
          }
        : prev
    );
    timer(() => {
      const current=stateRef.current;
      if(current.phase==='animating'&&current.index===current.questions.length-1&&current.timedOut>0){finishBattle();return;}
      setState((prev) => {
        if (prev.phase !== 'animating') return prev;
        if (prev.index === prev.questions.length - 1)
          return {
            ...prev,
            phase: 'reward',
            bossSpeech: 'Rương kho báu đã xuất hiện! Giơ 2 tay mở ngay nào!',
            feedback: `${world.bossName} đã bị đánh bại!`,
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
  }, [world.bossHurtLines, world.bossLastHpLine, world.bossName,finishBattle]);

  const openChest = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'reward') return;
    stateRef.current={...s,phase:'opening'};
    sfx.playChest();
    dispatchGameCommand('CHEST');
    setState((prev) =>
      prev.phase === 'reward'
        ? {
            ...prev,
            phase: 'opening',
            bossSpeech: 'Mưa vàng đang tuôn trào! Tuyệt vời quá!',
            feedback: 'Rương kho báu thần kỳ đang mở…',
          }
        : prev
    );
    timer(() => {
      finishBattle();
    }, 1550);
  }, [finishBattle]);

  const handleGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        // Whole-body answers are real movement; finger counting is not.
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
        answer(GESTURE_TO_OPTION[type],state.index);
      } else if (type === 'PUNCH') {
        if (stateRef.current.phase === 'attack') movesRef.current += 1;
        attack();
      } else if (type === 'OPEN_CHEST') {
        if (stateRef.current.phase === 'reward') movesRef.current += 1;
        openChest();
      }
    },
    [answer, attack, openChest,state.index]
  );

  const camera = useCameraGestures(handleGesture, state.phase, { resetKey: state.index });
  const totalQuestions = state.questions.length || QUESTIONS_PER_BATTLE;
  const monsterHpLeft =
    state.phase === 'reward' || state.phase === 'opening' || state.phase === 'complete'
      ? 0
      : Math.max(0, totalQuestions - state.index + state.timedOut - (state.phase === 'animating' ? 1 : 0));
  const isReview=Boolean(q&&reviewIdsRef.current.has(questionIdentity(q)||''));
  const superCombo = state.streak >= 2;
  const playing = state.phase !== 'loading' && state.phase !== 'complete';

  const confirmExit = () => {
    const midBattle = state.phase !== 'loading' && state.phase !== 'complete';
    if (!midBattle || window.confirm('Thoát trận đấu? Tiến độ trận này chưa được lưu.')) onExit();
  };

  let sheet: ReactNode = null;
  if (q && playing) {
    if (state.phase === 'question') {
      sheet = (
        <QuestionSheet
          tags={
            q.context || isReview ? (
              <>
                {q.context && (
                  <Chip tone="info" icon={<IconPin size={16} />}>
                    {q.context}
                  </Chip>
                )}
                {isReview && (
                  <Chip tone="brand" icon={<IconRefresh size={16} />}>
                    Ôn lại
                  </Chip>
                )}
              </>
            ) : undefined
          }
          question={q.text}
          visual={q.visual}
          speech={q.speech}
          speechFallback={!speakOn||speechFailed}
          onSpeak={()=>speakQuestion(q.text,q.options,lang,result=>{if(result==='error'||result==='unavailable')setSpeechFailed(true);},q.speech)}
          tools={
            <>
              <IconButton
                variant="outline"
                label={state.used5050 ? '50/50 (đã dùng)' : '50/50: loại hai đáp án sai'}
                disabled={state.used5050}
                onClick={usePower5050}
                className="lifeline"
              >
                <IconFiftyFifty />
              </IconButton>
              <IconButton
                variant="outline"
                label={state.usedHint ? 'Gợi ý (đã dùng)' : 'Gợi ý cách làm'}
                disabled={state.usedHint}
                onClick={usePowerHint}
                className="lifeline"
              >
                <IconBulb />
              </IconButton>
            </>
          }
          hint={state.hintVisible ? hintFor(q) : null}
          options={q.options}
          camera={camera}
          wrongChoice={state.selected}
          eliminated={state.eliminated}
          timerKey={state.index}
          timerPaused={readingQuestion}
          onTimeout={()=>answer(-1,state.index)}
          onSelect={index=>answer(index,state.index)}
          feedback={state.feedback ? { tone: 'bad', text: state.feedback } : null}
        />
      );
    } else if (state.phase === 'attack') {
      sheet = (
        <ActionSheet
          tone="good"
          icon={<IconBolt size={44} />}
          banner={state.feedback ? { tone: 'good', text: state.feedback } : null}
          title={
            superCombo
              ? 'Đấm mạnh ra trước để tung siêu chưởng!'
              : 'Đấm mạnh ra phía trước để bắn chưởng!'
          }
          actions={
            <Button size="lg" pulse onClick={attack} className="attack-button">
              {superCombo ? 'Siêu chưởng' : 'Tung chưởng'}
            </Button>
          }
        />
      );
    } else if (state.phase === 'reward') {
      sheet = (
        <ActionSheet
          tone="reward"
          icon={<IconChest size={44} />}
          title="Giơ cao cả hai tay để mở rương kho báu!"
          text={state.feedback}
          actions={
            <Button size="lg" variant="reward" pulse onClick={openChest} className="chest-button">
              Mở rương
            </Button>
          }
        />
      );
    } else {
      sheet = (
        <ActionSheet
          tone={state.phase === 'opening' ? 'reward' : 'good'}
          icon={state.phase === 'opening' ? <IconChest size={44} /> : <IconBolt size={44} />}
          title={state.feedback}
        />
      );
    }
  }

  return (
    <PlayShell
      className="arena-page"
      label="Đấu trường quái vật 3D"
      stageRef={stageRef}
      leave={{ kind: 'close', label: 'Thoát trận đấu', onClick: confirmExit }}
      progress={{
        value: state.questions.length ? state.index + (state.phase==='animating'||state.phase==='reward'||state.phase==='opening'?1:0) : 0,
        max: totalQuestions,
        label: `Câu ${Math.min(state.index + 1, totalQuestions)} trên ${totalQuestions}`,
      }}
      coins={walletCoins + (state.phase === 'complete' ? 0 : state.coins)}
      camera={camera}
      cameraPhase={state.phase}
      hud={
        playing ? (
          <>
            {/* The boss's hearts float above it in 3D; a duplicate HUD row only added clutter. */}
            <span className="sr-only" role="status">
              {monsterHpLeft > 0 ? 'Máu quái vật còn ' + monsterHpLeft + ' trên ' + totalQuestions : 'Quái vật đã bị hạ gục'}
            </span>
            {superCombo && (
              <Chip tone="reward" className="combo-chip" icon={<IconFlame size={18} />}>
                x{state.streak}
              </Chip>
            )}
            {state.bossSpeech && (
              <>
                <span className="hud-break" />
                {/* Keyed so every new line replays the fade: it speaks, then gets out of the way. */}
                <div key={state.bossSpeech} className="speech-bubble speech-fade" role="status">
                  <IconMonster size={28} color={world.badgeColor} />
                  <span>{state.bossSpeech}</span>
                </div>
              </>
            )}
          </>
        ) : undefined
      }
      sheet={sheet}
    >
      {state.phase === 'loading' && !loadError && (
        <div className="lesson-notice" role="status">
          <span className="ui-loader" />
          <strong>Đang mở cổng {world.worldName}…</strong>
          <small>Hôm nay luyện: {todayFocus}</small>
        </div>
      )}
      {loadError && (
        <div className="lesson-notice" role="alert">
          <h2>Không tải được câu hỏi</h2>
          <p>{loadError}</p>
          <div className="lesson-notice-actions">
            <Button icon={<IconRefresh size={20} />} onClick={() => setReloadKey((n) => n + 1)}>
              Thử lại
            </Button>
            <Button variant="secondary" onClick={onExit}>
              Quay lại
            </Button>
          </div>
        </div>
      )}
    </PlayShell>
  );
}
