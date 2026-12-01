import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile, SessionStats } from '../types';
import { generateDrivingMissions } from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import {
  mountDrivingScene,
  type DrivingSceneController,
} from '../game/modes/driving/DrivingScene';
import { CAR_CATALOG, OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import {
  useCameraGestures,
  type DriveFrame,
  type GestureType,
} from '../vision/useCameraGestures';
import { useSettingsStore } from '../settings/settingsStore';
import { CameraConsoleBar } from './CameraConsoleBar';
import { CameraAnswerGrid } from './CameraAnswerGrid';
import { useSpeakPrompt } from './useSpeakPrompt';
import { sfx } from '../game/soundEffects';

const GESTURE_TO_OPTION: Record<string, number> = {
  ANSWER_A: 0,
  ANSWER_B: 1,
  ANSWER_C: 2,
  ANSWER_D: 3,
};

export function DrivingModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: SessionStats) => void;
}) {
  const [run, setRun] = useState(0);
  // New numbers and a new road-safety question for every delivery run.
  const missions = useMemo(
    () => generateDrivingMissions(profile.grade, profile.difficulty),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.grade, profile.difficulty, run]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DrivingSceneController | null>(null);
  const startAt = useRef(Date.now());
  const sessionSavedRef = useRef(false);
  const movesRef = useRef(0);

  const { data, addReward, recordAttempt, selectOrBuyCar } = useProgressionStore();
  const activeCar = CAR_CATALOG.find((c) => c.id === data.selectedCar) || CAR_CATALOG[0];
  // The driver wears the outfit bought in the wardrobe, like the hero everywhere else.
  const driverOutfit = OUTFIT_CATALOG.find((o) => o.id === data.selectedOutfit) || OUTFIT_CATALOG[0];

  const [stopIdx, setStopIdx] = useState(0);
  const [arrivedModal, setArrivedModal] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [missesCurrent, setMissesCurrent] = useState(0);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [completed, setCompleted] = useState(false);
  const [showGarage, setShowGarage] = useState(false);
  const [toast, setToast] = useState('');
  const [bodyDriving, setBodyDriving] = useState(false);

  // Touch pedals and body steering feed the same car; a pressed button always wins.
  const touchRef = useRef({ throttle: 0, steer: 0 });
  const bodyRef = useRef({ throttle: 0, steer: 0, at: 0, turning: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stateRef = useRef({ stopIdx, arrivedModal, completed, missesCurrent, eliminated, firstTryCount, mistakes });
  stateRef.current = { stopIdx, arrivedModal, completed, missesCurrent, eliminated, firstTryCount, mistakes };

  const showToast = (text: string, ms: number) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(''), ms);
  };
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountDrivingScene(stageRef.current, {
      missions,
      bodyColor: activeCar.bodyColor,
      accentColor: activeCar.accentColor,
      speedBonus: activeCar.speedBonus,
      gender: profile.gender,
      suitColor: driverOutfit.suitColor,
      capeColor: driverOutfit.capeColor,
      onReachStop: () => {
        sfx.playPop();
        setArrivedModal(true);
      },
      onSpeedChange: setSpeedKmh,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // The car is recoloured through the controller; only a new route rebuilds the city.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missions]);

  useEffect(() => {
    ctrlRef.current?.setCarColors(activeCar.bodyColor, activeCar.accentColor, activeCar.speedBonus);
  }, [activeCar.bodyColor, activeCar.accentColor, activeCar.speedBonus]);

  const applyControls = useCallback(() => {
    const touch = touchRef.current,
      body = bodyRef.current;
    const bodyLive = performance.now() - body.at < 600;
    ctrlRef.current?.setControls(
      touch.throttle !== 0 ? touch.throttle : bodyLive ? body.throttle : 0,
      touch.steer !== 0 ? touch.steer : bodyLive ? body.steer : 0
    );
  }, []);

  const updateTouch = (nextThrottle?: number, nextSteer?: number) => {
    if (nextThrottle !== undefined) touchRef.current.throttle = nextThrottle;
    if (nextSteer !== undefined) touchRef.current.steer = nextSteer;
    applyControls();
  };

  const handleDriveFrame = useCallback(
    (frame: DriveFrame) => {
      const body = bodyRef.current;
      body.throttle = frame.tracking ? frame.throttle : 0;
      body.steer = frame.tracking ? frame.steer : 0;
      body.at = performance.now();
      // Each deliberate turn of the imaginary wheel counts as one movement.
      const turning = Math.abs(body.steer) > 0.5;
      if (turning && !body.turning) movesRef.current += 1;
      body.turning = turning;
      applyControls();
      const active = frame.tracking && frame.throttle > 0.2;
      setBodyDriving((prev) => (prev === active ? prev : active));
    },
    [applyControls]
  );

  const currentMission = missions[stopIdx];
  useSpeakPrompt(arrivedModal && !completed, currentMission?.prompt, currentMission?.options);

  const handleAnswer = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      const mission = missions[s.stopIdx];
      if (!mission || s.completed || !s.arrivedModal || s.eliminated.includes(idx)) return;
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
      ctrlRef.current?.celebrateDelivery();
      if (firstAttempt) recordAttempt(mission.topic, true);
      const nextFirstTry = s.firstTryCount + (firstAttempt ? 1 : 0);
      setFirstTryCount(nextFirstTry);
      setWrongChoice(null);
      setMissesCurrent(0);
      setEliminated([]);
      setFeedback('');

      const nextStop = s.stopIdx + 1;
      if (nextStop >= missions.length) {
        sfx.playChest();
        setArrivedModal(false);
        setCompleted(true);
        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          const earnedCoins = nextFirstTry * 25 + (missions.length - nextFirstTry) * 15;
          addReward('driving', earnedCoins, 65);
          onSaveSession({
            mode: 'driving',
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
        setArrivedModal(false);
        setStopIdx(nextStop);
        ctrlRef.current?.setActiveStop(nextStop);
        showToast(`✅ Giao hàng thành công tại ${mission.stopName}! ${mission.explanation}`, 3600);
      }
    },
    [missions, addReward, recordAttempt, onSaveSession]
  );

  const handleCameraGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
        handleAnswer(GESTURE_TO_OPTION[type]);
      }
    },
    [handleAnswer]
  );

  // Body steering while on the road, answer gestures at each delivery stop.
  const cameraPhase = completed ? 'complete' : arrivedModal ? 'question' : 'drive';
  const camera = useCameraGestures(handleCameraGesture, cameraPhase, {
    resetKey: `${run}-${stopIdx}-${arrivedModal ? 1 : 0}`,
    onDriveFrame: handleDriveFrame,
  });

  // Leaving the road (arrived / finished / camera off): the body must stop driving the car.
  useEffect(() => {
    if (cameraPhase === 'drive' && camera.status === 'ready') return;
    bodyRef.current = { throttle: 0, steer: 0, at: 0, turning: false };
    setBodyDriving(false);
    applyControls();
  }, [cameraPhase, camera.status, applyControls]);

  const handleCarSelect = (carId: string) => {
    sfx.playPop();
    showToast(selectOrBuyCar(carId).message, 2400);
  };

  const startNewRun = () => {
    sfx.playPop();
    sessionSavedRef.current = false;
    movesRef.current = 0;
    startAt.current = Date.now();
    touchRef.current = { throttle: 0, steer: 0 };
    setStopIdx(0);
    setArrivedModal(false);
    setMistakes(0);
    setMissesCurrent(0);
    setEliminated([]);
    setFirstTryCount(0);
    setWrongChoice(null);
    setFeedback('');
    setCompleted(false);
    setRun((n) => n + 1);
  };

  const cameraDriving = camera.status === 'ready' && cameraPhase === 'drive';

  return (
    <main className="game-page">
      <div className="game-toolbar">
        <div className="game-brand">
          <button className="btn-plain" onClick={onBackToHub} aria-label="Về thành phố">
            ←
          </button>
          <span className="mark">🚗</span>
          <strong>DRIVING CITY 3D · BÉ LÁI XE GIAO HÀNG</strong>
        </div>
        <div className="toolbar-right">
          <span className="hud-chip gold">💰 {data.coins} xu</span>
          <span className="hud-chip">⚡ {speedKmh} km/h</span>
          <span className="hud-chip">
            📦 Chuyến {Math.min(stopIdx + (completed ? 1 : 0), missions.length)}/{missions.length}
          </span>
          <button
            type="button"
            className="sound-pill"
            onClick={() => {
              sfx.playPop();
              setShowGarage((v) => !v);
            }}
          >
            🚘 Gara Xe
          </button>
        </div>
      </div>

      <section className="game-viewport" aria-label="Thành phố lái xe 3D">
        <div className="phaser-stage" ref={stageRef} />

        {/* Active Navigation GPS Banner */}
        {!completed && currentMission && (
          <div className="hub-top-bar">
            <span className="hud-chip">
              🧭 Đích đến: {currentMission.stopEmoji} {currentMission.stopName} —{' '}
              {currentMission.directionHint}
            </span>
            {cameraDriving && !arrivedModal && (
              <span className={'hud-chip' + (bodyDriving ? ' gold' : '')}>
                {bodyDriving
                  ? '🙌 Đang lái bằng tay! Nghiêng vô lăng để rẽ'
                  : '🙌 Giơ hai tay như cầm vô lăng để xe chạy'}
              </span>
            )}
          </div>
        )}

        {toast && <div className="world-toast">{toast}</div>}

        {/* Garage Car Upgrade Shop */}
        {showGarage && (
          <div className="wardrobe-modal" role="dialog" aria-label="Gara nâng cấp xe 3D">
            <div className="wardrobe-head">
              <strong>🚘 Gara Xe Thành Phố (💰 {data.coins} xu)</strong>
              <button type="button" onClick={() => setShowGarage(false)} aria-label="Đóng gara">
                ✕
              </button>
            </div>
            <div className="wardrobe-grid">
              {CAR_CATALOG.map((car) => {
                const owned = data.unlockedCars.includes(car.id);
                const selected = data.selectedCar === car.id;
                return (
                  <button
                    key={car.id}
                    type="button"
                    className={'wardrobe-item' + (selected ? ' selected' : '')}
                    onClick={() => handleCarSelect(car.id)}
                  >
                    <span className="wardrobe-emoji">{car.emoji}</span>
                    <strong>{car.name}</strong>
                    <small>
                      {selected ? '✅ Đang lái' : owned ? 'Chọn xe' : `💰 ${car.price} xu`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Camera-First Delivery Math / Traffic Safety Modal on Arrival */}
        {arrivedModal && currentMission && !completed && (
          <div className="question-card">
            <div className="question-top">
              <span className="badge-difficulty">
                {currentMission.stopEmoji} ĐÃ TỚI {currentMission.stopName.toUpperCase()}!
              </span>
              <span className="badge-phase">
                {camera.answerMode === 'body'
                  ? '🙆 DÙNG TAY CHỌN THÙNG HÀNG GIAO!'
                  : '🖐 GIƠ 1–4 NGÓN CHỌN THÙNG HÀNG GIAO!'}
              </span>
            </div>
            <h2>{currentMission.prompt}</h2>
            <CameraAnswerGrid
              options={currentMission.options}
              camera={camera}
              theme="crates"
              wrongChoice={wrongChoice}
              eliminated={eliminated}
              onSelect={handleAnswer}
            />
            {feedback && <div className="question-hint">{feedback}</div>}
          </div>
        )}

        {/* Completion Celebration */}
        {completed && (
          <div className="question-card">
            <div className="action-prompt">
              <div className="action-emoji">🏆</div>
              <div className="action-copy">
                <h2>
                  Tài xế siêu hạng! Đã giao xong {missions.length}/{missions.length} điểm an toàn (
                  {firstTryCount} câu đúng ngay lần đầu)!
                </h2>
              </div>
              <button type="button" className="btn btn-gold" onClick={startNewRun}>
                🚚 Giao chuyến mới
              </button>
              <button type="button" className="btn btn-primary" onClick={onBackToHub}>
                🏙️ Về Thành Phố
              </button>
            </div>
          </div>
        )}

        {/* On-Screen Touch Steering & Pedals when driving */}
        {!arrivedModal && !completed && (
          <div className="driving-controls-overlay">
            <div className="steer-group">
              <button
                type="button"
                className="drive-btn"
                onPointerDown={() => updateTouch(undefined, 1)}
                onPointerUp={() => updateTouch(undefined, 0)}
                onPointerLeave={() => updateTouch(undefined, 0)}
                onPointerCancel={() => updateTouch(undefined, 0)}
                aria-label="Rẽ trái"
              >
                ◀ TRÁI
              </button>
              <button
                type="button"
                className="drive-btn"
                onPointerDown={() => updateTouch(undefined, -1)}
                onPointerUp={() => updateTouch(undefined, 0)}
                onPointerLeave={() => updateTouch(undefined, 0)}
                onPointerCancel={() => updateTouch(undefined, 0)}
                aria-label="Rẽ phải"
              >
                PHẢI ▶
              </button>
            </div>
            <div className="pedal-group">
              <button
                type="button"
                className="drive-btn brake"
                onPointerDown={() => updateTouch(-1, undefined)}
                onPointerUp={() => updateTouch(0, undefined)}
                onPointerLeave={() => updateTouch(0, undefined)}
                onPointerCancel={() => updateTouch(0, undefined)}
                aria-label="Lùi xe"
              >
                ⬇ LÙI
              </button>
              <button
                type="button"
                className="drive-btn gas"
                onPointerDown={() => updateTouch(1, undefined)}
                onPointerUp={() => updateTouch(0, undefined)}
                onPointerLeave={() => updateTouch(0, undefined)}
                onPointerCancel={() => updateTouch(0, undefined)}
                aria-label="Đạp ga tiến tới"
              >
                ⬆ GA TIẾN
              </button>
            </div>
          </div>
        )}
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
