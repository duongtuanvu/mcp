import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile, SessionStats } from '../types';
import { generateBuilderMissions } from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import {
  mountBuilderScene,
  type BuilderSceneController,
} from '../game/modes/builder/BuilderScene';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { useSettingsStore } from '../settings/settingsStore';
import { CameraConsoleBar } from './CameraConsoleBar';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { useSpeakPrompt } from './useSpeakPrompt';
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
  onSaveSession: (stats: SessionStats) => void;
}) {
  // Fresh numbers every time the child enters the building site.
  const missions = useMemo(
    () => generateBuilderMissions(profile.grade, profile.difficulty),
    [profile.grade, profile.difficulty]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<BuilderSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);
  const movesRef = useRef(0);

  const { data, addReward, recordAttempt, saveHouse } = useProgressionStore();
  const activeOutfit =
    OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stepIndex, setStepIndex] = useState(0);
  const [wallHex, setWallHex] = useState(WALL_COLORS[0].hex);
  const [roofHex, setRoofHex] = useState(ROOF_COLORS[0].hex);
  const [mistakes, setMistakes] = useState(0);
  const [missesCurrent, setMissesCurrent] = useState(0);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [houseName, setHouseName] = useState(`Ngôi nhà Lớp ${profile.grade} của ${profile.name}`);
  const [savedNotice, setSavedNotice] = useState(false);

  // Refs to avoid stale closures in camera gesture callbacks
  const stateRef = useRef({ stepIndex, completed, missesCurrent, eliminated, firstTryCount, mistakes });
  stateRef.current = { stepIndex, completed, missesCurrent, eliminated, firstTryCount, mistakes };

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountBuilderScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      gender: profile.gender,
      wallHex,
      roofHex,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // The scene is built once; colours are pushed through the controller afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentMission = missions[stepIndex];
  useSpeakPrompt(!completed, currentMission?.prompt, currentMission?.options);

  const handleChoose = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      const mission = missions[s.stepIndex];
      if (s.completed || !mission || s.eliminated.includes(idx)) return;
      const firstAttempt = s.missesCurrent === 0;

      if (idx !== mission.correct) {
        sfx.playWrong();
        setMistakes((m) => m + 1);
        setMissesCurrent(s.missesCurrent + 1);
        setEliminated([...s.eliminated, idx]);
        setWrongChoice(idx);
        if (firstAttempt) recordAttempt(mission.topic, false);
        setFeedback(wrongFeedback({ ...mission, subject: 0 }, s.missesCurrent + 1));
        return;
      }

      sfx.playCorrect();
      if (firstAttempt) recordAttempt(mission.topic, true);
      const nextFirstTry = s.firstTryCount + (firstAttempt ? 1 : 0);
      setFirstTryCount(nextFirstTry);
      setWrongChoice(null);
      setMissesCurrent(0);
      setEliminated([]);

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
            mode: 'builder',
            subject: 0,
            correct: nextFirstTry,
            asked: missions.length,
            mistakes: s.mistakes,
            coins: earnedCoins,
            moves: movesRef.current,
            durationMs: Math.min(3600000, Date.now() - startAt.current),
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
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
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
          <span className="hud-chip gold">💰 {data.coins} xu</span>
          <span className="hud-chip">
            🏗️ Tiến độ: {Math.min(stepIndex + (completed ? 1 : 0), missions.length)}/{missions.length}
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
                aria-label={'Sơn tường màu ' + c.name}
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
                aria-label={'Sơn mái màu ' + c.name}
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
                <span className="badge-phase">
                  {camera.answerMode === 'body'
                    ? '🙆 DÙNG TAY CHỌN KHỐI VẬT LIỆU XÂY NHÀ!'
                    : '🖐 GIƠ 1–4 NGÓN CHỌN KHỐI VẬT LIỆU XÂY NHÀ!'}
                </span>
              </div>
              <h2>{currentMission.prompt}</h2>
              <CameraAnswerGrid
                options={currentMission.options}
                camera={camera}
                theme="bricks"
                wrongChoice={wrongChoice}
                eliminated={eliminated}
                onSelect={handleChoose}
              />
              {feedback && <div className="question-hint">{feedback}</div>}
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
                    aria-label="Tên ngôi nhà"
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
