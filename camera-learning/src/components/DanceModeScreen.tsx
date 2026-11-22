import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '../types';
import {
  DANCE_MOVES,
  generateDanceQuiz,
  generateDanceRoutine,
} from '../learning/learningEngine.mjs';
import type { DanceMove } from '../learning/types';
import { mountDanceScene, type DanceSceneController } from '../game/modes/dance/DanceScene';
import type { HeroAnimState } from '../game/character/HeroRig';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { CameraConsoleBar } from './CameraConsoleBar';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { sfx } from '../game/soundEffects';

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

export function DanceModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: {
    correct: number;
    asked: number;
    mistakes: number;
    coins: number;
    durationMs: number;
  }) => void;
}) {
  const [tempoMode, setTempoMode] = useState<'medium' | 'hard' | 'very-hard'>(profile.difficulty);
  const routine = useMemo(
    () => generateDanceRoutine(profile.grade, tempoMode),
    [profile.grade, tempoMode]
  );
  const midQuiz = useMemo(() => generateDanceQuiz(profile.grade), [profile.grade]);
  const midPoint = Math.floor(routine.steps.length / 2);

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DanceSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);

  const { data, addReward, recordAttempt } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stepIdx, setStepIdx] = useState(0);
  const [quizActive, setQuizActive] = useState(false);
  const [quizDone, setQuizDone] = useState(false);
  const [quizWrong, setQuizWrong] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hits, setHits] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [statusMsg, setStatusMsg] = useState(
    'Bật Camera AI và làm theo tư thế của anh hùng 3D (hoặc chạm nút chế độ vận động nhẹ)!'
  );
  const [completed, setCompleted] = useState(false);

  const currentMove: DanceMove | undefined = routine.steps[stepIdx];
  const stateRef = useRef({ stepIdx, completed, quizActive, quizDone, combo, hits, mistakes });
  stateRef.current = { stepIdx, completed, quizActive, quizDone, combo, hits, mistakes };

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountDanceScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (completed) {
      ctrlRef.current?.setPoseAnim('celebrate');
      return;
    }
    if (quizActive) {
      ctrlRef.current?.setPoseAnim('idle');
      return;
    }
    if (currentMove) {
      ctrlRef.current?.setPoseAnim(MOVE_TO_ANIM[currentMove.id] || 'idle');
    }
  }, [currentMove, completed, quizActive]);

  const handleQuizAnswer = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      if (!s.quizActive || s.completed) return;
      if (idx !== midQuiz.correct) {
        sfx.playWrong();
        setQuizWrong(idx);
        setMistakes((m) => m + 1);
        recordAttempt('english_actions', false);
        setStatusMsg('Chưa đúng rồi! ' + midQuiz.explanation + ' Con giơ ngón tay chọn lại nhé!');
        return;
      }
      sfx.playCorrect();
      ctrlRef.current?.triggerSuccessBurst();
      recordAttempt('english_actions', true);
      setQuizWrong(null);
      setQuizActive(false);
      setQuizDone(true);
      setScore((sc) => sc + 150);
      setStatusMsg('🎉 Chuẩn xác! ' + midQuiz.explanation + ' Mở khóa nửa sau bài nhảy nào!');
    },
    [midQuiz, recordAttempt]
  );

  const performMove = useCallback(
    (poseKey: string, skipped = false) => {
      const s = stateRef.current;
      if (s.completed || s.quizActive) return;
      const move = routine.steps[s.stepIdx];
      if (!move) return;

      if (!skipped && poseKey !== move.poseKey) {
        sfx.playWrong();
        setCombo(0);
        setMistakes((m) => m + 1);
        recordAttempt('english_actions', false);
        setStatusMsg(`Chưa khớp tư thế! Hãy làm: "${move.english}" (${move.vietnamese})`);
        return;
      }

      if (!skipped) {
        sfx.playCorrect();
        ctrlRef.current?.triggerSuccessBurst();
        recordAttempt('english_actions', true);
      } else {
        sfx.playPop();
      }

      const nextCombo = skipped ? 0 : s.combo + 1;
      const nextHits = skipped ? s.hits : s.hits + 1;
      const pts = skipped ? 0 : 100 + nextCombo * 25;
      setCombo(nextCombo);
      setHits(nextHits);
      setScore((sc) => sc + pts);

      const nextIdx = s.stepIdx + 1;
      if (nextIdx === midPoint && !s.quizDone) {
        setStepIdx(nextIdx);
        setQuizActive(true);
        setStatusMsg('🌟 Thử thách tiếng Anh giữa bài! Giơ 1–4 ngón tay chọn đáp án đúng!');
        return;
      }

      setStatusMsg(
        skipped
          ? '⏭ Đã bỏ qua động tác khó (chế độ vận động nhẹ)!'
          : `✨ TUYỆT VỜI! "${move.english}" +${pts} điểm (Combo x${nextCombo})`
      );

      if (nextIdx >= routine.steps.length) {
        sfx.playChest();
        setCompleted(true);
        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          const earnedCoins = Math.max(20, nextHits * 15);
          addReward('dance', earnedCoins, 55);
          onSaveSession({
            correct: nextHits,
            asked: routine.steps.length,
            mistakes: s.mistakes,
            coins: earnedCoins,
            durationMs: Date.now() - startAt.current,
          });
        }
      } else {
        setStepIdx(nextIdx);
      }
    },
    [routine.steps, midPoint, addReward, recordAttempt, onSaveSession]
  );

  // REAL MediaPipe Body Pose ('dance') for dance steps, and MediaPipe Hand ('question') for mid-song quiz!
  const cameraPhase = completed ? 'complete' : quizActive ? 'question' : 'dance';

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
    resetKey: `${stepIdx}-${quizActive ? 'q' : 'd'}`,
  });

  const restartDance = (nextTempo: 'medium' | 'hard' | 'very-hard') => {
    sfx.playPop();
    sessionSavedRef.current = false;
    setTempoMode(nextTempo);
    setStepIdx(0);
    setQuizActive(false);
    setQuizDone(false);
    setQuizWrong(null);
    setScore(0);
    setCombo(0);
    setHits(0);
    setMistakes(0);
    setCompleted(false);
    startAt.current = Date.now();
    setStatusMsg('Bắt đầu bài nhảy mới nào! 🎶');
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
              onClick={() => restartDance(lv)}
            >
              {lv === 'medium' ? '🎵 Nhẹ nhàng' : lv === 'hard' ? '🎶 Sôi động' : '⚡ Siêu tốc'}
            </button>
          ))}
        </div>

        <div className="question-card">
          {!completed && quizActive ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">🇬🇧 THỬ THÁCH KIẾN THỨC GIỮA BÀI</span>
                <span className="badge-phase">🖐 GIƠ 1–4 NGÓN CHỌN ĐÁP ÁN MỞ KHÓA NHỊP TIẾP!</span>
              </div>
              <h2>{midQuiz.prompt}</h2>
              <CameraAnswerGrid
                options={midQuiz.options}
                camera={camera}
                theme="dance-quiz"
                wrongChoice={quizWrong}
                onSelect={handleQuizAnswer}
              />
              <div className="question-hint">🎵 {statusMsg}</div>
            </>
          ) : !completed && currentMove ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">
                  🕺 POSE AI · {currentMove.bodyPart} ({currentMove.direction})
                </span>
                <button
                  type="button"
                  className="power-chip"
                  onClick={() => performMove(currentMove.poseKey, true)}
                >
                  ⏭ Bỏ qua động tác khó
                </button>
              </div>
              <h2>
                {currentMove.emoji} {currentMove.english}{' '}
                <small style={{ color: '#ffeaa7', fontSize: '0.72em' }}>
                  — {currentMove.vietnamese}
                </small>
              </h2>
              {camera.cameraActive && camera.detectedPose === currentMove.poseKey && (
                <div className="camera-hold-bar" style={{ marginBottom: 8 }}>
                  <div style={{ width: Math.round((camera.holdProgress || 0) * 100) + '%' }} />
                </div>
              )}
              <div className="dance-pad-grid">
                {DANCE_MOVES.slice(0, 5).map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    className={
                      'answer answer-color-' +
                      (idx % 4) +
                      (currentMove.id === m.id ? ' answer-aiming' : '')
                    }
                    onClick={() => performMove(m.poseKey, false)}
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
                  Màn trình diễn hoàn hảo! Đạt {score} điểm ({hits}/{routine.steps.length} nhịp đúng)
                </h2>
              </div>
              <button type="button" className="btn btn-gold" onClick={() => restartDance(tempoMode)}>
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
