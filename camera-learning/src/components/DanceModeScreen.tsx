import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Difficulty, Profile, SessionStats } from '../types';
import {
  DANCE_MOVES,
  generateDanceQuiz,
  generateDanceRoutine,
} from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import type { DanceMove } from '../learning/types';
import { mountDanceScene, type DanceSceneController } from '../game/modes/dance/DanceScene';
import type { HeroAnimState } from '../game/character/HeroRig';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { useSettingsStore } from '../settings/settingsStore';
import { usePlayPause } from '../settings/playPause';
import { CameraConsoleBar } from './CameraConsoleBar';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { useSpeakPrompt } from './useSpeakPrompt';
import { sfx } from '../game/soundEffects';
import { speak } from '../game/speech';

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
  medium: '🎵 Nhẹ nhàng',
  hard: '🎶 Sôi động',
  'very-hard': '⚡ Siêu tốc',
};

export function DanceModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: SessionStats) => void;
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
  const midQuiz = useMemo(() => generateDanceQuiz(profile.grade), [profile.grade, run]);
  const midPoint = Math.floor(routine.steps.length / 2);
  const padMoves = profile.grade <= 2 ? DANCE_MOVES.slice(0, 4) : DANCE_MOVES;

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DanceSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);
  const quizMissesRef = useRef(0);
  const stepStartRef = useRef(0);
  /** `run:step` of the beat that was already scored — a timeout and a hit can race for one beat. */
  const scoredBeatRef = useRef('');

  const { data, addReward, recordAttempt } = useProgressionStore();
  const musicOn = useSettingsStore((s) => s.music);
  const guardPaused = usePlayPause((s) => s.paused);
  const toggleMusic = useSettingsStore((s) => s.toggleMusic);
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

  useSpeakPrompt(quizActive && !completed, midQuiz.prompt, midQuiz.options);

  const finish = useCallback(
    (finalHits: number) => {
      sfx.playChest();
      setCompleted(true);
      if (sessionSavedRef.current) return;
      sessionSavedRef.current = true;
      const quizFirstTry = quizMissesRef.current === 0 ? 1 : 0;
      const earnedCoins = Math.max(20, finalHits * 12 + quizFirstTry * 20);
      addReward('dance', earnedCoins, 55);
      onSaveSession({
        mode: 'dance',
        subject: 1,
        // Only the English question counts as "học"; the poses are reported as movement.
        correct: quizFirstTry,
        asked: 1,
        mistakes: quizMissesRef.current,
        coins: earnedCoins,
        moves: finalHits,
        durationMs: Math.min(3600000, Date.now() - startAt.current),
      });
    },
    [addReward, onSaveSession]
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
        setStatusMsg(`✨ TUYỆT VỜI! "${move.english}" +${pts} điểm (Combo x${nextCombo})`);
      } else {
        setMisses(s.misses + 1);
        setStatusMsg(`⏰ Lỡ nhịp "${move.english}" rồi — không sao, làm động tác tiếp theo nào!`);
      }

      const nextIdx = s.stepIdx + 1;
      if (nextIdx === midPoint && !s.quizDone) {
        setStepIdx(nextIdx);
        setQuizActive(true);
        setStatusMsg('🌟 Thử thách tiếng Anh giữa bài! Chọn đáp án đúng để mở nửa sau bài nhảy.');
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
      if (!s.quizActive || s.completed || s.quizEliminated.includes(idx)) return;
      const firstAttempt = quizMissesRef.current === 0;
      if (idx !== midQuiz.correct) {
        sfx.playWrong();
        quizMissesRef.current += 1;
        setQuizWrong(idx);
        setQuizEliminated([...s.quizEliminated, idx]);
        if (firstAttempt) recordAttempt('english_actions', false);
        setStatusMsg(wrongFeedback(midQuiz, quizMissesRef.current));
        return;
      }
      sfx.playCorrect();
      ctrlRef.current?.triggerSuccessBurst();
      if (firstAttempt) recordAttempt('english_actions', true);
      setQuizWrong(null);
      setQuizEliminated([]);
      setQuizActive(false);
      setQuizDone(true);
      setScore((sc) => sc + 150);
      setStatusMsg('🎉 Chuẩn xác! ' + midQuiz.explanation + ' Mở khóa nửa sau bài nhảy nào!');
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
    setStatusMsg(autoStart ? 'Bắt đầu bài nhảy mới nào! 🎶' : 'Chọn nhịp rồi nhấn Bắt đầu nhảy!');
  };

  const startSong = () => {
    sfx.playPop();
    startAt.current = Date.now();
    setStarted(true);
    setStatusMsg('🎶 Nghe tên động tác bằng tiếng Anh và làm theo anh hùng 3D nào!');
  };

  return (
    <main className="game-page">
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={onBackToHub} aria-label="Về thành phố">
            ←
          </button>
          <span className="mark">💃</span>
          <strong>DANCE STUDIO 3D · POSE AI & TIẾNG ANH</strong>
        </div>
        <div className="toolbar-right">
          <span className="hud-chip gold">🎵 {score} điểm</span>
          <span className="hud-chip">🔥 Combo x{combo}</span>
          <span className="hud-chip">
            Nhịp {Math.min(stepIdx + 1, routine.steps.length)}/{routine.steps.length}
          </span>
          <button
            type="button"
            className="sound-pill"
            onClick={() => void toggleMusic()}
            aria-pressed={musicOn}
          >
            {musicOn ? '🎧 Nhạc: Bật' : '🔕 Nhạc: Tắt'}
          </button>
        </div>
      </div>

      <section className="game-viewport" aria-label="Sân khấu âm nhạc 3D">
        <div className="phaser-stage" ref={stageRef} />

        {/* Tempo Selector */}
        <div className="dance-tempo-bar">
          {(['medium', 'hard', 'very-hard'] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              className={'power-chip' + (tempoMode === lv ? ' active-shield' : '')}
              onClick={() => resetSong(lv, false)}
            >
              {TEMPO_LABELS[lv]}
            </button>
          ))}
        </div>

        <div className="question-card">
          {!started && !completed ? (
            <div className="action-prompt">
              <div className="action-emoji">🎤</div>
              <div className="action-copy">
                <h2>
                  Bài nhảy {TEMPO_LABELS[tempoMode].replace(/^\S+\s/, '')}: {routine.steps.length} động
                  tác + 1 câu hỏi tiếng Anh
                </h2>
                <p className="action-explain">
                  Mỗi động tác có {routine.moveSeconds} giây. Làm đúng tư thế và giữ yên nửa giây để ghi
                  điểm — lỡ nhịp cũng không sao!
                </p>
              </div>
              <button type="button" className="btn btn-gold btn-3d-pulse" onClick={startSong}>
                ▶ Bắt đầu nhảy
              </button>
            </div>
          ) : !completed && quizActive ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">🇬🇧 THỬ THÁCH KIẾN THỨC GIỮA BÀI</span>
                <span className="badge-phase">
                  {camera.answerMode === 'body'
                    ? '🙆 DÙNG TAY CHỌN ĐÁP ÁN MỞ KHÓA NHỊP TIẾP!'
                    : '🖐 GIƠ 1–4 NGÓN CHỌN ĐÁP ÁN MỞ KHÓA NHỊP TIẾP!'}
                </span>
              </div>
              <h2>{midQuiz.prompt}</h2>
              <CameraAnswerGrid
                options={midQuiz.options}
                camera={camera}
                theme="dance-quiz"
                wrongChoice={quizWrong}
                eliminated={quizEliminated}
                onSelect={handleQuizAnswer}
              />
              <div className="question-hint">{statusMsg}</div>
            </>
          ) : !completed && currentMove ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">
                  🕺 POSE AI · {currentMove.bodyPart} ({currentMove.direction})
                </span>
                <button type="button" className="power-chip" onClick={() => advance(false)}>
                  ⏭ Bỏ qua động tác khó
                </button>
              </div>
              <h2>
                {currentMove.emoji} {currentMove.english}{' '}
                <small className="dance-translation">— {currentMove.vietnamese}</small>
              </h2>
              <div
                className={'dance-beat-bar' + (timeLeft < 0.3 ? ' hurry' : '')}
                role="progressbar"
                aria-label="Thời gian còn lại của động tác"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(timeLeft * 100)}
              >
                <div style={{ width: Math.round(timeLeft * 100) + '%' }} />
              </div>
              {camera.cameraActive && camera.detectedPose === currentMove.poseKey && (
                <div className="camera-hold-bar dance-hold">
                  <div style={{ width: Math.round((camera.holdProgress || 0) * 100) + '%' }} />
                </div>
              )}
              <div className="dance-pad-grid">
                {padMoves.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    className={
                      'answer answer-color-' +
                      (idx % 4) +
                      (currentMove.id === m.id ? ' answer-aiming' : '')
                    }
                    onClick={() => performMove(m.poseKey, true)}
                  >
                    <span className="answer-letter">{m.emoji}</span>
                    <span className="answer-content">
                      <span className="answer-text">{m.english.replace('!', '')}</span>
                      <span className="answer-finger-hint">
                        {camera.cameraActive ? 'Pose AI / Chạm' : m.direction}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="question-hint">🎵 {statusMsg}</div>
            </>
          ) : (
            <div className="action-prompt">
              <div className="action-emoji">🌟</div>
              <div className="action-copy">
                <h2>
                  {hits === routine.steps.length ? 'Màn trình diễn hoàn hảo!' : 'Hoàn thành bài nhảy!'}{' '}
                  {score} điểm · {hits}/{routine.steps.length} động tác đúng nhịp
                  {misses > 0 ? ` · lỡ ${misses} nhịp` : ''}
                </h2>
              </div>
              <button type="button" className="btn btn-gold" onClick={() => resetSong(tempoMode, true)}>
                🎶 Nhảy bài nữa
              </button>
              <button type="button" className="btn btn-primary" onClick={onBackToHub}>
                🏙️ Về Thành Phố
              </button>
            </div>
          )}
        </div>
      </section>

      <CameraConsoleBar
        camera={camera}
        phase={cameraPhase}
        onExit={onBackToHub}
        onExitLabel="Về Thành Phố"
      />
    </main>
  );
}
