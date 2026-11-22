import { useEffect, useMemo, useRef, useState } from 'react';
import type { Profile } from '../types';
import { generateDrivingMissions } from '../learning/learningEngine.mjs';
import {
  mountDrivingScene,
  type DrivingSceneController,
} from '../game/modes/driving/DrivingScene';
import { CAR_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { sfx } from '../game/soundEffects';

export function DrivingModeScreen({
  profile,
  onBackToHub,
  onSaveSession,
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: { correct: number; asked: number; mistakes: number; coins: number; durationMs: number }) => void;
}) {
  const missions = useMemo(
    () => generateDrivingMissions(profile.grade, profile.difficulty),
    [profile.grade, profile.difficulty]
  );

  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DrivingSceneController | null>(null);
  const startAt = useRef(Date.now());

  const { data, addReward, recordAttempt, selectOrBuyCar } = useProgressionStore();
  const activeCar = CAR_CATALOG.find((c) => c.id === data.selectedCar) || CAR_CATALOG[0];

  const [stopIdx, setStopIdx] = useState(0);
  const [arrivedModal, setArrivedModal] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [missedCurrent, setMissedCurrent] = useState(false);
  const [firstTryCount, setFirstTryCount] = useState(0);
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [completed, setCompleted] = useState(false);
  const [showGarage, setShowGarage] = useState(false);
  const [toast, setToast] = useState('');

  const throttleRef = useRef(0);
  const steerRef = useRef(0);

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountDrivingScene(stageRef.current, {
      missions,
      bodyColor: activeCar.bodyColor,
      accentColor: activeCar.accentColor,
      speedBonus: activeCar.speedBonus,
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
  }, [missions]);

  useEffect(() => {
    ctrlRef.current?.setCarColors(activeCar.bodyColor, activeCar.accentColor, activeCar.speedBonus);
  }, [activeCar.bodyColor, activeCar.accentColor, activeCar.speedBonus]);

  const updateTouch = (nextThrottle?: number, nextSteer?: number) => {
    if (nextThrottle !== undefined) throttleRef.current = nextThrottle;
    if (nextSteer !== undefined) steerRef.current = nextSteer;
    ctrlRef.current?.setControls(throttleRef.current, steerRef.current);
  };

  const currentMission = missions[stopIdx];

  const handleAnswer = (idx: number) => {
    if (!currentMission || completed) return;
    if (idx !== currentMission.correct) {
      sfx.playWrong();
      setMistakes((m) => m + 1);
      setMissedCurrent(true);
      setWrongChoice(idx);
      recordAttempt(currentMission.topic, false);
      setFeedback('Chưa chính xác! ' + currentMission.explanation + ' Con chọn lại nhé!');
      return;
    }

    sfx.playCorrect();
    ctrlRef.current?.celebrateDelivery();
    recordAttempt(currentMission.topic, true);
    const nextFirstTry = firstTryCount + (missedCurrent ? 0 : 1);
    setFirstTryCount(nextFirstTry);
    setWrongChoice(null);
    setMissedCurrent(false);
    setFeedback('');

    const nextStop = stopIdx + 1;
    if (nextStop >= missions.length) {
      sfx.playChest();
      setArrivedModal(false);
      setCompleted(true);
      const earnedCoins = nextFirstTry * 25 + (missions.length - nextFirstTry) * 15;
      addReward('driving', earnedCoins, 65);
      onSaveSession({
        correct: nextFirstTry,
        asked: missions.length,
        mistakes,
        coins: earnedCoins,
        durationMs: Date.now() - startAt.current,
      });
    } else {
      setArrivedModal(false);
      setStopIdx(nextStop);
      ctrlRef.current?.setActiveStop(nextStop);
      setToast(`✅ Giao hàng thành công tại ${currentMission.stopName}! Tiếp tục đi theo mũi tên vàng!`);
      setTimeout(() => setToast(''), 2800);
    }
  };

  const handleCarSelect = (carId: string) => {
    sfx.playPop();
    const res = selectOrBuyCar(carId);
    setToast(res.message);
    setTimeout(() => setToast(''), 2400);
  };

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
          <span className="hud-chip gold">🪙 {data.coins} xu</span>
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
          </div>
        )}

        {toast && <div className="world-toast">{toast}</div>}

        {/* Garage Car Upgrade Shop */}
        {showGarage && (
          <div className="wardrobe-modal" role="dialog" aria-label="Gara nâng cấp xe 3D">
            <div className="wardrobe-head">
              <strong>🚘 Gara Xe Thành Phố (🪙 {data.coins} xu)</strong>
              <button type="button" onClick={() => setShowGarage(false)}>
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
                      {selected ? '✅ Đang lái' : owned ? 'Chọn xe' : `🪙 ${car.price} xu`}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Delivery Math / Traffic Safety Modal on Arrival */}
        {arrivedModal && currentMission && !completed && (
          <div className="question-card">
            <div className="question-top">
              <span className="badge-difficulty">
                {currentMission.stopEmoji} ĐÃ TỚI {currentMission.stopName.toUpperCase()}!
              </span>
              <span className="badge-phase">HOÀN THÀNH ĐƠN HÀNG</span>
            </div>
            <h2>{currentMission.prompt}</h2>
            <div className="answer-grid">
              {currentMission.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  className={
                    'answer answer-color-' + idx + (wrongChoice === idx ? ' answer-wrong' : '')
                  }
                  onClick={() => handleAnswer(idx)}
                >
                  <span className="answer-letter">{'ABCD'[idx]}</span>
                  <span className="answer-text">{opt}</span>
                </button>
              ))}
            </div>
            {feedback && <div className="question-hint">💡 {feedback}</div>}
          </div>
        )}

        {/* Completion Celebration */}
        {completed && (
          <div className="question-card">
            <div className="action-prompt">
              <div className="action-emoji">🏆</div>
              <div className="action-copy">
                <h2>
                  Tài xế siêu hạng! Đã giao xong {missions.length}/{missions.length} điểm an toàn!
                </h2>
              </div>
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
                aria-label="Đạp ga tiến tới"
              >
                ⬆ GA TIẾN
              </button>
            </div>
          </div>
        )}
      </section>
      <p className="game-note">
        Dùng phím WASD / Mũi tên hoặc nút cảm ứng để lái xe 3D theo mũi tên vàng trên nóc xe tới 3
        điểm giao hàng!
      </p>
    </main>
  );
}
