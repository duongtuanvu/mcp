import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '../types';
import { DANCE_MOVES, generateDanceRoutine } from '../learning/learningEngine.mjs';
import type { DanceMove } from '../learning/types';
import { mountDanceScene, type DanceSceneController } from '../game/modes/dance/DanceScene';
import type { HeroAnimState } from '../game/character/HeroRig';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { sfx } from '../game/soundEffects';

const MOVE_TO_ANIM: Record<string, HeroAnimState> = {
  left_up: 'dance_left',
  right_up: 'dance_right',
  both_up: 'dance_both',
  cross_arms: 'dance_cross',
  power_punch: 'dance_punch',
};

export function DanceModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: { correct: number; asked: number; mistakes: number; coins: number; durationMs: number }) => void;
}) {
  const [tempoMode, setTempoMode] = useState<'medium' | 'hard' | 'very-hard'>(profile.difficulty);
  const routine = useMemo(
    () => generateDanceRoutine(profile.grade, tempoMode),
    [profile.grade, tempoMode]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DanceSceneController | null>(null);
  const startAt = useRef(Date.now());

  const { data, addReward, recordAttempt } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stepIdx, setStepIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [hits, setHits] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Nhìn anh hùng 3D và làm theo động tác tiếng Anh nhé!');
  const [completed, setCompleted] = useState(false);

  const currentMove: DanceMove | undefined = routine.steps[stepIdx];
  const stepIdxRef = useRef(stepIdx);
  stepIdxRef.current = stepIdx;
  const completedRef = useRef(completed);
  completedRef.current = completed;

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
    if (currentMove) {
      ctrlRef.current?.setPoseAnim(MOVE_TO_ANIM[currentMove.id] || 'idle');
    }
  }, [currentMove, completed]);

  const performMove = useCallback(
    (poseKey: string, skipped = false) => {
      if (completedRef.current) return;
      const move = routine.steps[stepIdxRef.current];
      if (!move) return;

      if (!skipped && poseKey !== move.poseKey) {
        sfx.playWrong();
        setCombo(0);
        setMistakes((m) => m + 1);
        recordAttempt('english_actions', false);
        setStatusMsg(`Chưa khớp rồi! Hãy làm: "${move.english}" (${move.vietnamese})`);
        return;
      }

      if (!skipped) {
        sfx.playCorrect();
        ctrlRef.current?.triggerSuccessBurst();
        recordAttempt('english_actions', true);
      } else {
        sfx.playPop();
      }

      const nextCombo = skipped ? 0 : combo + 1;
      const nextHits = skipped ? hits : hits + 1;
      const pts = skipped ? 0 : 100 + nextCombo * 25;
      setCombo(nextCombo);
      setHits(nextHits);
      setScore((s) => s + pts);
      setStatusMsg(
        skipped
          ? '⏭ Đã bỏ qua động tác khó (chế độ vận động nhẹ)!'
          : `✨ TUYỆT VỜI! "${move.english}" +${pts} điểm (Combo x${nextCombo})`
      );

      const nextIdx = stepIdxRef.current + 1;
      if (nextIdx >= routine.steps.length) {
        sfx.playChest();
        setCompleted(true);
        const earnedCoins = Math.max(20, nextHits * 15);
        addReward('dance', earnedCoins, 55);
        onSaveSession({
          correct: nextHits,
          asked: routine.steps.length,
          mistakes,
          coins: earnedCoins,
          durationMs: Date.now() - startAt.current,
        });
      } else {
        setStepIdx(nextIdx);
      }
    },
    [routine.steps, combo, hits, mistakes, addReward, recordAttempt, onSaveSession]
  );

  // Camera AI integration (Pose punch for PUNCH moves, Hand gestures 1-4 for A/B/C/D moves)
  const cameraPhase = completed
    ? 'complete'
    : currentMove?.poseKey === 'PUNCH'
      ? 'attack'
      : 'question';

  const handleGesture = useCallback(
    (type: GestureType) => {
      performMove(type, false);
    },
    [performMove]
  );

  const camera = useCameraGestures(handleGesture, cameraPhase);

  const restartDance = (nextTempo: 'medium' | 'hard' | 'very-hard') => {
    sfx.playPop();
    setTempoMode(nextTempo);
    setStepIdx(0);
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
          <strong>DANCE STUDIO 3D · NHẢY & HỌC TIẾNG ANH</strong>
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

        {/* Tempo / Difficulty Selector */}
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
          {!completed && currentMove ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">
                  🇬🇧 {currentMove.bodyPart} · {currentMove.direction}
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
              <div className="dance-pad-grid">
                {DANCE_MOVES.map((m, idx) => (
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
                      <span className="answer-finger-hint">{m.direction}</span>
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

      {/* Reusable Camera Calibration & Pose Controls */}
      <div className="game-controls camera-console">
        <div className="camera-monitor">
          <video
            ref={camera.videoRef}
            className={'camera-preview-video' + (camera.facingMode === 'user' ? ' mirrored' : '')}
            autoPlay
            muted
            playsInline
          />
          {!camera.cameraActive && (
            <span className="camera-preview-placeholder">
              📷<small>Camera Nhảy</small>
            </span>
          )}
          {camera.cameraActive && <span className="camera-preview-live">● LIVE</span>}
        </div>
        <div className="control-copy">
          <strong>💃 Hiệu chuẩn Camera AI: {camera.cameraActive ? 'ĐÃ BẬT' : 'CHẾ ĐỘ CHẠM'}</strong>
          <span>
            {camera.cameraActive
              ? camera.tracking
                ? 'Đã nhận diện người chơi! Hãy thực hiện động tác hoặc giơ 1–4 ngón.'
                : 'Đứng lùi lại để camera thấy rõ tay & vai, hoặc chạm nút nhảy bên trên.'
              : 'Có thể bật Camera AI hoặc nhảy trực tiếp bằng các nút cảm ứng (vận động nhẹ).'}
          </span>
        </div>
        <div className="control-actions">
          {camera.status === 'off' || camera.status === 'error' ? (
            <button className="btn btn-primary" onClick={camera.start}>
              ● Bật Camera Nhảy
            </button>
          ) : (
            <button className="btn btn-soft" onClick={camera.stop}>
              ■ Tắt Camera
            </button>
          )}
          <button className="btn btn-soft" onClick={onBackToHub}>
            Về Thành Phố
          </button>
        </div>
      </div>
    </main>
  );
}
