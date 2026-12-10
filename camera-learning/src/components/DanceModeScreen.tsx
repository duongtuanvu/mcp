import {isPlayPaused,isTooClose} from '../settings/playPause';
import {generateMovementQuestions} from '../game/movementMath.mjs';
import type {Question} from '../types';
import {recordModeAttempt} from '../progression/progressionStore';
import { avatarIndexOf } from './avatars';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Difficulty, Profile, SessionStats } from '../types';
import {
  DANCE_MOVES,
  generateDanceRoutine,
} from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import { answerCoins, correctAnswerFeedback, danceSessionCoins } from '../game/rules.mjs';
import type { DanceMove } from '../learning/types';
import { mountDanceScene, type DanceSceneController } from '../game/modes/dance/DanceScene';
import type { HeroAnimState } from '../game/character/HeroRig';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { useSettingsStore } from '../settings/settingsStore';
import { usePlayPause } from '../settings/playPause';
import {useMovementSpeech} from './useMovementSpeech';
import { sfx } from '../game/soundEffects';
import { speak, speakQuestion } from '../game/speech';
import {
  Button,
  Chip,
  IconFlame,
  IconMusic,
  IconPlay,
  IconPose,
  IconSkip,
  IconStar,
  ProgressBar,
  Segmented,
  cleanText,
  type PoseName,
} from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet, QuestionSheet } from './play/QuestionSheet';

const MOVE_TO_POSE: Record<string, PoseName> = {
  left_up: 'left',
  right_up: 'right',
  both_up: 'both',
  clap: 'clap',
  lean_left: 'leanLeft',
  lean_right: 'leanRight',
  power_punch: 'punch',
};

const MOVE_TO_ANIM: Record<string, HeroAnimState> = {
  left_up: 'dance_left',
  right_up: 'dance_right',
  both_up: 'dance_both',
  clap: 'dance_cross',
  lean_left: 'dance_left',
  lean_right: 'dance_right',
  power_punch: 'dance_punch',
};

const GESTURE_TO_OPTION: Record<string, number> = {
  ANSWER_A: 0,
  ANSWER_B: 1,
  ANSWER_C: 2,
  ANSWER_D: 3,
};

const TEMPO_LABELS: Record<Difficulty, string> = {
  medium: 'Nhẹ nhàng',
  hard: 'Sôi động',
  'very-hard': 'Siêu tốc',
};

export function DanceModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
  focusQuestions=[],
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: SessionStats) => void;
  focusQuestions?: Question[];
}) {
  const [tempoMode, setTempoMode] = useState<Difficulty>(profile.difficulty);
  const [run, setRun] = useState(0);
  // A new random routine and a new English question for every song.
  const routine = useMemo(
    () => generateDanceRoutine(profile.grade, tempoMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.grade, tempoMode, run]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const midQuiz = useMemo(() => (()=>{const q=generateMovementQuestions(profile.grade,1)[0];return {...q,prompt:q.text,visual:undefined};})(), [profile.grade, run]);
  const midPoint = Math.floor(routine.steps.length / 2);
  const padMoves = profile.grade <= 2 ? DANCE_MOVES.slice(0, 4) : DANCE_MOVES;

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DanceSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);
  const quizMissesRef = useRef(0);
  const quizTimedOutRef=useRef(false);
  const stepStartRef = useRef(0);
  /** `run:step` of the beat that was already scored — a timeout and a hit can race for one beat. */
  const scoredBeatRef = useRef('');

  const { data, addReward, recordAttempt } = useProgressionStore();
  const musicOn = useSettingsStore((s) => s.music);
  const guardPaused = usePlayPause((s) => s.paused);
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [started, setStarted] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [quizActive, setQuizActive] = useState(false);
  const [quizDone, setQuizDone] = useState(false);
  const [quizWrong, setQuizWrong] = useState<number | null>(null);
  const [quizEliminated, setQuizEliminated] = useState<number[]>([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [timeLeft, setTimeLeft] = useState(1);
  const [statusMsg, setStatusMsg] = useState(
    'Bật Camera AI, đứng lùi lại ~1,5m rồi nhấn Bắt đầu nhảy!'
  );
  const [completed, setCompleted] = useState(false);

  const currentMove: DanceMove | undefined = routine.steps[stepIdx];
  const stateRef = useRef({ started, stepIdx, completed, quizActive, quizDone, quizEliminated, combo, hits, misses });
  stateRef.current = { started, stepIdx, completed, quizActive, quizDone, quizEliminated, combo, hits, misses };

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountDanceScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      gender: profile.gender,
      avatar: avatarIndexOf(profile),
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // The stage is built once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (completed) ctrlRef.current?.setPoseAnim('celebrate');
    else if (quizActive || !started) ctrlRef.current?.setPoseAnim('idle');
    else if (currentMove) ctrlRef.current?.setPoseAnim(MOVE_TO_ANIM[currentMove.id] || 'idle');
  }, [currentMove, completed, quizActive, started]);

  // Background beat follows the routine tempo while the song is playing.
  const playing = started && !completed;
  useEffect(() => {
    if (playing && musicOn && !guardPaused) sfx.startBeat(routine.tempoBpm);
    else sfx.stopBeat();
    return () => sfx.stopBeat();
  }, [playing, musicOn, guardPaused, routine.tempoBpm]);

  // Call each move out loud in English — that is the vocabulary being taught.
  useEffect(() => {
    if (!playing || quizActive || !currentMove) return;
    if (useSettingsStore.getState().speakQuestions) speak(currentMove.english, 'en-US', 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, quizActive, stepIdx, run]);

  const readingQuestion=useMovementSpeech(quizActive && !completed,midQuiz.prompt);

  const finish = useCallback(
    (finalHits: number) => {
      sfx.playChest();
      setCompleted(true);
      if (sessionSavedRef.current) return;
      sessionSavedRef.current = true;
      const quizFirstTry = quizMissesRef.current === 0 ? 1 : 0;
      const earnedCoins = danceSessionCoins(finalHits,quizTimedOutRef.current?0:answerCoins(quizMissesRef.current));
      addReward('dance', earnedCoins, 55);
      onSaveSession({
        mode: 'dance',
        subject: midQuiz.subject,
        // Only the quiz counts as learning; poses count as movement.
        correct: quizFirstTry,
        asked: 1,
        mistakes: quizMissesRef.current,
        coins: earnedCoins,
        moves: finalHits,
        durationMs: Math.min(3600000, Date.now() - startAt.current),
      });
    },
    [addReward, onSaveSession,midQuiz.subject]
  );

  /** Move on to the next beat: `hit` = the child struck the pose in time. */
  const advance = useCallback(
    (hit: boolean) => {
      const s = stateRef.current;
      if (!s.started || s.completed || s.quizActive) return;
      const move = routine.steps[s.stepIdx];
      if (!move) return;
      // Each beat is scored exactly once, even if the clock runs out in the same frame as a hit.
      const beat = run + ':' + s.stepIdx;
      if (scoredBeatRef.current === beat) return;
      scoredBeatRef.current = beat;

      const nextCombo = hit ? s.combo + 1 : 0;
      const nextHits = s.hits + (hit ? 1 : 0);
      const pts = hit ? 100 + nextCombo * 25 : 0;
      setCombo(nextCombo);
      setHits(nextHits);
      if (hit) {
        sfx.playCorrect();
        ctrlRef.current?.triggerSuccessBurst();
        setScore((sc) => sc + pts);
        setStatusMsg(`Tuyệt vời! "${move.english}" +${pts} điểm (combo x${nextCombo})`);
      } else {
        setMisses(s.misses + 1);
        setStatusMsg(`Lỡ nhịp "${move.english}" rồi — không sao, làm động tác tiếp theo nào!`);
      }

      const nextIdx = s.stepIdx + 1;
      if (nextIdx === midPoint && !s.quizDone) {
        setStepIdx(nextIdx);
        setQuizActive(true);
        setStatusMsg('Thử thách giữa bài! Chọn đáp án đúng để mở nửa sau bài nhảy.');
        return;
      }
      if (nextIdx >= routine.steps.length) finish(nextHits);
      else setStepIdx(nextIdx);
    },
    [routine.steps, midPoint, finish, run]
  );

  const handleQuizAnswer = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      if (isPlayPaused()||isTooClose()||!s.quizActive || s.completed || s.quizEliminated.includes(idx)) return;
      if(idx===-1){
        if(quizMissesRef.current===0)recordModeAttempt(midQuiz,midQuiz.subject,false);
        quizTimedOutRef.current=true;quizMissesRef.current++;
        stateRef.current={...s,quizActive:false,quizDone:true,quizEliminated:[]};
        setQuizWrong(null);setQuizEliminated([]);setQuizActive(false);setQuizDone(true);
        sfx.playWrong();setStatusMsg('Hết giờ! '+midQuiz.explanation+' — tiếp tục nhảy nào!');return;
      }
      const firstAttempt = quizMissesRef.current === 0;
      if (idx !== midQuiz.correct) {
        sfx.playWrong();
        quizMissesRef.current += 1;
        stateRef.current = { ...s, quizEliminated: [...s.quizEliminated, idx] };
        setQuizWrong(idx);
        setQuizEliminated([...s.quizEliminated, idx]);
        if (firstAttempt) recordModeAttempt(midQuiz,midQuiz.subject,false);
        setStatusMsg(wrongFeedback(midQuiz, quizMissesRef.current));
        return;
      }
      stateRef.current = { ...s, quizActive: false, quizDone: true, quizEliminated: [] };
      sfx.playCorrect();
      ctrlRef.current?.triggerSuccessBurst();
      if (firstAttempt) recordModeAttempt(midQuiz,midQuiz.subject,true);
      setQuizWrong(null);
      setQuizEliminated([]);
      setQuizActive(false);
      setQuizDone(true);
      // Keep rhythm scoring unchanged; only the quiz's 150 points follow the attempt rule.
      setScore((sc) => sc + answerCoins(quizMissesRef.current) * 7.5);
      setStatusMsg(correctAnswerFeedback(quizMissesRef.current) + midQuiz.explanation + ' Mở khóa nửa sau bài nhảy nào!');
    },
    [midQuiz, recordAttempt]
  );

  /**
   * A pose arrived from the camera or a pad button. Only the requested pose matters: anything else
   * (arms passing through other positions on the way) is ignored instead of being punished.
   */
  const performMove = useCallback(
    (poseKey: string, fromTouch: boolean) => {
      const s = stateRef.current;
      if (!s.started || s.completed || s.quizActive) return;
      const move = routine.steps[s.stepIdx];
      if (!move) return;
      if (poseKey === move.poseKey) advance(true);
      else if (fromTouch) {
        sfx.playPop();
        setStatusMsg(`Chưa khớp! Bài hát đang gọi: "${move.english}" (${move.vietnamese})`);
      }
    },
    [routine.steps, advance]
  );

  const cameraPhase = completed ? 'complete' : !started ? 'idle' : quizActive ? 'question' : 'dance';

  const handleGesture = useCallback(
    (type: GestureType) => {
      if (stateRef.current.quizActive) {
        if (type in GESTURE_TO_OPTION) handleQuizAnswer(GESTURE_TO_OPTION[type]);
      } else {
        performMove(type, false);
      }
    },
    [handleQuizAnswer, performMove]
  );

  const camera = useCameraGestures(handleGesture, cameraPhase, {
    resetKey: `${run}-${stepIdx}-${quizActive ? 'q' : 'd'}`,
  });

  // Beat clock: each pose has `moveSeconds`. It waits while the camera/AI is still starting up.
  const cameraStarting = camera.status === 'requesting' || camera.status === 'loading';
  useEffect(() => {
    if (!started || completed || quizActive || cameraStarting || guardPaused) return;
    stepStartRef.current = performance.now();
    setTimeLeft(1);
    const total = routine.moveSeconds * 1000;
    const id = setInterval(() => {
      const left = 1 - (performance.now() - stepStartRef.current) / total;
      if (left <= 0) {
        clearInterval(id);
        advance(false);
      } else setTimeLeft(left);
    }, 100);
    return () => clearInterval(id);
  }, [started, completed, quizActive, cameraStarting, guardPaused, stepIdx, run, routine.moveSeconds, advance]);

  const resetSong = (nextTempo: Difficulty, autoStart: boolean) => {
    sfx.playPop();
    sessionSavedRef.current = false;
    quizMissesRef.current = 0;
    quizTimedOutRef.current=false;
    setTempoMode(nextTempo);
    setRun((n) => n + 1);
    setStepIdx(0);
    setQuizActive(false);
    setQuizDone(false);
    setQuizWrong(null);
    setQuizEliminated([]);
    setScore(0);
    setCombo(0);
    setHits(0);
    setMisses(0);
    setCompleted(false);
    setStarted(autoStart);
    startAt.current = Date.now();
    setStatusMsg(autoStart ? 'Bắt đầu bài nhảy mới nào!' : 'Chọn nhịp rồi nhấn Bắt đầu nhảy!');
  };

  const startSong = () => {
    sfx.playPop();
    startAt.current = Date.now();
    setStarted(true);
    setStatusMsg('Nghe tên động tác bằng tiếng Anh và làm theo siêu anh hùng nào!');
  };

  const total = routine.steps.length;
  const tempoPicker = (
    <Segmented<Difficulty>
      label="Nhịp bài nhảy"
      hideLabel
      size="sm"
      value={tempoMode}
      onChange={(lv) => resetSong(lv, false)}
      options={(['medium', 'hard', 'very-hard'] as const).map((lv) => ({ value: lv, label: TEMPO_LABELS[lv] }))}
    />
  );

  let sheet: ReactNode;
  if (!started && !completed) {
    sheet = (
      <ActionSheet
        className="dance-intro"
        icon={<IconMusic size={40} />}
        title={`Bài nhảy ${TEMPO_LABELS[tempoMode].toLowerCase()}: ${total} động tác + 1 câu hỏi ${midQuiz.subject===0?'Toán':'tiếng Anh'}`}
        text={`Mỗi động tác có ${routine.moveSeconds} giây. Làm đúng tư thế và giữ yên nửa giây để ghi điểm — lỡ nhịp cũng không sao!`}
        actions={
          <>
            {tempoPicker}
            <Button size="lg" wide pulse icon={<IconPlay size={22} />} onClick={startSong} className="dance-start">
              Bắt đầu nhảy
            </Button>
          </>
        }
      />
    );
  } else if (!completed && quizActive) {
    sheet = (
      <QuestionSheet
        tags={
          <Chip tone="info" icon={<IconStar size={16} />}>
            Thử thách {midQuiz.subject===0?'Toán':'tiếng Anh'} giữa bài
          </Chip>
        }
        question={midQuiz.prompt}
          visual={midQuiz.visual}
        onSpeak={() => speakQuestion(midQuiz.prompt, [])}
        options={midQuiz.options}
        camera={camera}
        wrongChoice={quizWrong}
        eliminated={quizEliminated}
        timerKey={run} timerPaused={readingQuestion}
        onTimeout={()=>handleQuizAnswer(-1)}
        onSelect={handleQuizAnswer}
        feedback={quizWrong !== null ? { tone: 'bad', text: statusMsg } : null}
      />
    );
  } else if (!completed && currentMove) {
    const holding = camera.cameraActive && camera.detectedPose === currentMove.poseKey;
    sheet = (
      <div className="dance-sheet">
        <div className="dance-head">
          <span className="asheet-icon">
            <IconPose size={44} pose={MOVE_TO_POSE[currentMove.id] || 'stand'} />
          </span>
          <div className="asheet-copy">
            <h2 className="asheet-title" lang="en">
              {currentMove.english}
            </h2>
            <p className="asheet-text">{currentMove.vietnamese}</p>
          </div>
          <Button variant="ghost" size="sm" icon={<IconSkip size={18} />} onClick={() => advance(false)}>
            Bỏ qua
          </Button>
        </div>
        <ProgressBar
          className="dance-beat-bar"
          tone={timeLeft < 0.3 ? 'red' : 'yellow'}
          value={Math.round(timeLeft * 100)}
          label="Thời gian còn lại của động tác"
        />
        {holding && (
          <ProgressBar
            className="hold-bar"
            tone="blue"
            value={Math.round((camera.holdProgress || 0) * 100)}
            label="Đang giữ tư thế"
          />
        )}
        <div className={'dance-pad-grid pads-' + padMoves.length}>
          {padMoves.map((m) => (
            <button
              key={m.id}
              type="button"
              className={'pose-pad' + (currentMove.id === m.id ? ' is-current' : '')}
              onClick={() => performMove(m.poseKey, true)}
            >
              <IconPose size={30} pose={MOVE_TO_POSE[m.id] || 'stand'} />
              <span lang="en">{m.english.replace('!', '').toLowerCase()}</span>
            </button>
          ))}
        </div>
        <p className="dance-status" role="status">
          {cleanText(statusMsg)}
        </p>
      </div>
    );
  } else {
    sheet = (
      <ActionSheet
        tone="reward"
        icon={<IconStar size={44} />}
        title={hits === total ? 'Màn trình diễn hoàn hảo!' : 'Hoàn thành bài nhảy!'}
        text={`${score} điểm · ${hits}/${total} động tác đúng nhịp${misses > 0 ? ` · lỡ ${misses} nhịp` : ''}`}
        actions={
          <>
            <Button variant="secondary" onClick={onBackToHub}>
              Về thành phố
            </Button>
            <Button size="lg" onClick={() => resetSong(tempoMode, true)} className="dance-again">
              Nhảy bài nữa
            </Button>
          </>
        }
      >
        {tempoPicker}
      </ActionSheet>
    );
  }

  return (
    <PlayShell
      className="dance-page"
      label="Sân khấu âm nhạc 3D"
      stageRef={stageRef}
      leave={{ kind: 'close', label: 'Về thành phố', onClick: onBackToHub }}
      progress={{
        value: completed ? total : stepIdx,
        max: total,
        label: `Nhịp ${Math.min(stepIdx + 1, total)} trên ${total}`,
      }}
      coins={data.coins + (started && !completed ? danceSessionCoins(hits, quizDone&&!quizTimedOutRef.current ? answerCoins(quizMissesRef.current) : 0) : 0)}
      camera={camera}
      cameraPhase={cameraPhase}
      hud={
        started ? (
          <>
            <Chip tone="reward" icon={<IconStar size={18} />}>
              {score}
              <span className="sr-only"> điểm</span>
            </Chip>
            {combo > 0 && (
              <Chip tone="reward" icon={<IconFlame size={18} />}>
                <span className="sr-only">Combo </span>x{combo}
              </Chip>
            )}
          </>
        ) : undefined
      }
      sheet={sheet}
    />
  );
}
