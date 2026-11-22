import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '../types';
import { generateBuilderMissions } from '../learning/learningEngine.mjs';
import {
  mountBuilderScene,
  type BuilderSceneController,
} from '../game/modes/builder/BuilderScene';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { CameraConsoleBar } from './CameraConsoleBar';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { sfx } from '../game/soundEffects';

const WALL_COLORS = [
  { name: 'Vàng Kem', hex: '#ffeaa7' },
  { name: 'Xanh Ngọc', hex: '#81ecec' },
  { name: 'Hồng Phấn', hex: '#fab1a0' },
  { name: 'Tím Nhạt', hex: '#a29bfe' },
];

const ROOF_COLORS = [
  { name: 'Đỏ Gạch', hex: '#ff6b6b' },
  { name: 'Xanh Biển', hex: '#48dbfb' },
  { name: 'Tím Hoàng Gia', hex: '#8e44ad' },
  { name: 'Cam Tươi', hex: '#ff9f1a' },
];

const GESTURE_TO_OPTION: Record<string, number> = {
  ANSWER_A: 0,
  ANSWER_B: 1,
  ANSWER_C: 2,
  ANSWER_D: 3,
};

export function BuilderModeScreen({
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
  const missions = useMemo(
    () => generateBuilderMissions(profile.grade, profile.difficulty),
    [profile.grade, profile.difficulty]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<BuilderSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);

  const { data, addReward, recordAttempt, saveHouse } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stepIndex, setStepIndex] = useState(0);
  const [wallHex, setWallHex] = useState(WALL_COLORS[0].hex);
  const [roofHex, setRoofHex] = useState(ROOF_COLORS[0].hex);
  const [mistakes, setMistakes] = useState(0);
  const [missedCurrent, setMissedCurrent] = useState(false);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [houseName, setHouseName] = useState(`Ngôi nhà Lớp ${profile.grade} của ${profile.name}`);
  const [savedNotice, setSavedNotice] = useState(false);

  // Refs to avoid stale closures in camera gesture callbacks
  const stateRef = useRef({ stepIndex, completed, missedCurrent, firstTryCount, mistakes });
  stateRef.current = { stepIndex, completed, missedCurrent, firstTryCount, mistakes };

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountBuilderScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      wallHex,
      roofHex,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  const currentMission = missions[stepIndex];

  const handleChoose = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      const mission = missions[s.stepIndex];
      if (s.completed || !mission) return;

      if (idx !== mission.correct) {
        sfx.playWrong();
        setMistakes((m) => m + 1);
        setMissedCurrent(true);
        setWrongChoice(idx);
        recordAttempt(mission.topic, false);
        setFeedback('Chưa khớp bản vẽ rồi! ' + mission.explanation + ' Con giơ ngón tay chọn lại nhé!');
        return;
      }

      sfx.playCorrect();
      recordAttempt(mission.topic, true);
      const nextFirstTry = s.firstTryCount + (s.missedCurrent ? 0 : 1);
      setFirstTryCount(nextFirstTry);
      setWrongChoice(null);
      setMissedCurrent(false);

      const nextStageCount = s.stepIndex + 1;
      ctrlRef.current?.setStageCompleted(nextStageCount);

      if (nextStageCount >= missions.length) {
        sfx.playChest();
        ctrlRef.current?.celebrate();
        setCompleted(true);
        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          const earnedCoins = nextFirstTry * 20 + (missions.length - nextFirstTry) * 10;
          addReward('builder', earnedCoins, 60);
          setFeedback(
            `🎉 Xuất sắc! Ngôi nhà 3D đã hoàn thiện (+${earnedCoins} xu & +60 XP Kiến Trúc Sư)!`
          );
          onSaveSession({
            correct: nextFirstTry,
            asked: missions.length,
            mistakes: s.mistakes,
            coins: earnedCoins,
            durationMs: Date.now() - startAt.current,
          });
        }
      } else {
        setFeedback('✅ ' + mission.explanation);
        setStepIndex(nextStageCount);
      }
    },
    [missions, addReward, recordAttempt, onSaveSession]
  );

  const handleCameraGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        handleChoose(GESTURE_TO_OPTION[type]);
      }
    },
    [handleChoose]
  );

  const camera = useCameraGestures(handleCameraGesture, completed ? 'complete' : 'question', {
    resetKey: stepIndex,
  });

  const applyColors = (nextWall: string, nextRoof: string) => {
    sfx.playPop();
    setWallHex(nextWall);
    setRoofHex(nextRoof);
    ctrlRef.current?.setColors(nextWall, nextRoof);
  };

  const handleSaveHouse = () => {
    sfx.playCorrect();
    saveHouse({
      name: houseName.trim() || `Nhà của ${profile.name}`,
      wallColor: wallHex,
      roofColor: roofHex,
      grade: profile.grade,
    });
    setSavedNotice(true);
  };

  return (
    <main className="game-page">
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={onBackToHub} aria-label="Về thành phố">
            ←
          </button>
          <span className="mark">🏗️</span>
          <strong>BUILDER WORLD · BÉ LÀM KIẾN TRÚC SƯ</strong>
          <span className="muted mobile-hide">/ Lớp {profile.grade}</span>
        </div>
        <div className="toolbar-right">
          <span className="hud-chip gold">🪙 {data.coins} xu</span>
          <span className="hud-chip">
            🏗️ Tiến độ: {Math.min(stepIndex + (completed ? 1 : 0), 5)}/5
          </span>
          <span className="camera-pill" role="status">
            <span className={'signal ' + (camera.cameraActive ? 'online' : '')} />{' '}
            {camera.status === 'ready'
              ? 'Camera AI · ' + camera.fps + ' FPS'
              : camera.cameraActive
                ? 'Đang tải AI'
                : 'Camera chưa bật'}
          </span>
        </div>
      </div>

      <section className="game-viewport" aria-label="Công trường xây dựng 3D">
        <div className="phaser-stage" ref={stageRef} />

        {/* Live Color Painter Strip */}
        <div className="builder-painter-bar">
          <div className="painter-group">
            <span>🎨 Tường:</span>
            {WALL_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={'color-dot' + (wallHex === c.hex ? ' active' : '')}
                style={{ background: c.hex }}
                title={c.name}
                onClick={() => applyColors(c.hex, roofHex)}
              />
            ))}
          </div>
          <div className="painter-group">
            <span>🏠 Mái:</span>
            {ROOF_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                className={'color-dot' + (roofHex === c.hex ? ' active' : '')}
                style={{ background: c.hex }}
                title={c.name}
                onClick={() => applyColors(wallHex, c.hex)}
              />
            ))}
          </div>
        </div>

        <div className="question-card">
          {!completed && currentMission ? (
            <>
              <div className="question-top">
                <span className="badge-difficulty">📐 {currentMission.stageTitle}</span>
                <span className="badge-phase">🖐 GIƠ 1–4 NGÓN CHỌN KHỐI VẬT LIỆU XÂY NHÀ!</span>
              </div>
              <h2>{currentMission.prompt}</h2>
              <CameraAnswerGrid
                options={currentMission.options}
                camera={camera}
                theme="bricks"
                wrongChoice={wrongChoice}
                onSelect={handleChoose}
              />
              {feedback && <div className="question-hint">💡 {feedback}</div>}
            </>
          ) : (
            <div className="action-prompt builder-complete-box">
              <div className="action-emoji">🏡</div>
              <div className="action-copy">
                <h2>{feedback}</h2>
                <div className="builder-save-row">
                  <input
                    className="builder-name-input"
                    value={houseName}
                    maxLength={40}
                    onChange={(e) => setHouseName(e.target.value)}
                    placeholder="Đặt tên ngôi nhà của bé…"
                  />
                  {!savedNotice ? (
                    <button type="button" className="btn btn-gold" onClick={handleSaveHouse}>
                      💾 Lưu công trình
                    </button>
                  ) : (
                    <span className="hud-chip gold">✅ Đã lưu vào Thành Phố!</span>
                  )}
                  <button type="button" className="btn btn-primary" onClick={onBackToHub}>
                    🏙️ Về Thành Phố
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <CameraConsoleBar
        camera={camera}
        phase={completed ? 'complete' : 'question'}
        onExit={onBackToHub}
        onExitLabel="Về Thành Phố"
      />
    </main>
  );
}
