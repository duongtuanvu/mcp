import {isPlayPaused,isTooClose} from '../settings/playPause';
import {movementMissions} from '../game/movementMath.mjs';
import type {Question} from '../types';
import {recordModeAttempt} from '../progression/progressionStore';
import { avatarIndexOf } from './avatars';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Profile, SessionStats } from '../types';
import { generateDrivingMissions } from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import { answerCoins, correctAnswerFeedback } from '../game/rules.mjs';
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
import {useMovementSpeech} from './useMovementSpeech';
import { sfx } from '../game/soundEffects';
import { speakQuestion } from '../game/speech';
import {
  Button,
  Chip,
  ChipButton,
  IconArrowDown,
  IconArrowLeft,
  IconArrowRight,
  IconArrowUp,
  IconCar,
  IconCarArt,
  IconCheck,
  IconCoin,
  IconGauge,
  IconPin,
  IconTrophy,
  IconWheel,
  Sheet,
  Toast,
  cleanText,
} from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet, QuestionSheet } from './play/QuestionSheet';

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');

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
  focusQuestions=[],
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: SessionStats) => void;
  focusQuestions?: Question[];
}) {
  const [run, setRun] = useState(0);
  // New numbers and a new road-safety question for every delivery run.
  const missions = useMemo(
    () => movementMissions(generateDrivingMissions(profile.grade, 'medium'),profile.grade),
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
  const [roundCoins, setRoundCoins] = useState(0);
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const [completed, setCompleted] = useState(false);
  const [showGarage, setShowGarage] = useState(false);
  const [toast, setToast] = useState('');
  /** Result of the last tap in the garage (chosen, bought, not enough coins). */
  const [shopNote, setShopNote] = useState('');
  const [bodyDriving, setBodyDriving] = useState(false);

  // Touch pedals and body steering feed the same car; a pressed button always wins.
  const touchRef = useRef({ throttle: 0, steer: 0 });
  const bodyRef = useRef({ throttle: 0, steer: 0, at: 0, turning: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stateRef = useRef({ stopIdx, arrivedModal, completed, missesCurrent, eliminated, firstTryCount, mistakes, roundCoins });
  stateRef.current = { stopIdx, arrivedModal, completed, missesCurrent, eliminated, firstTryCount, mistakes, roundCoins };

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
      avatar: avatarIndexOf(profile),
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
  const readingQuestion=useMovementSpeech(arrivedModal && !completed,currentMission?.prompt);

  const handleAnswer = useCallback(
    (idx: number, expected?: number) => {
      const s = stateRef.current;
      if(expected!==undefined&&expected!==s.stopIdx)return;
      const mission = missions[s.stopIdx];
      if (isPlayPaused()||isTooClose()||!mission || s.completed || !s.arrivedModal || s.eliminated.includes(idx)) return;
      const timedOut=idx===-1,totalMistakes=s.mistakes+Number(timedOut);
      if(timedOut){setMistakes(totalMistakes);if(s.missesCurrent===0)recordModeAttempt(mission,0,false);}
      const firstAttempt = !timedOut && s.missesCurrent === 0;

      if (!timedOut && idx !== mission.correct) {
        sfx.playWrong();
        stateRef.current = { ...s, mistakes: s.mistakes + 1, missesCurrent: s.missesCurrent + 1, eliminated: [...s.eliminated, idx] };
        setMistakes((m) => m + 1);
        setMissesCurrent(s.missesCurrent + 1);
        setEliminated([...s.eliminated, idx]);
        setWrongChoice(idx);
        if (firstAttempt) recordModeAttempt(mission,0,false);
        setFeedback(wrongFeedback({ ...mission, subject: 0 }, s.missesCurrent + 1));
        return;
      }

      if(timedOut)sfx.playWrong();else sfx.playCorrect();
      if(!timedOut)ctrlRef.current?.celebrateDelivery();
      if (firstAttempt) recordModeAttempt(mission,0,true);
      const nextFirstTry = s.firstTryCount + (firstAttempt ? 1 : 0);
      const earnedCoins = s.roundCoins + (timedOut?0:answerCoins(s.missesCurrent,25));
      setRoundCoins(earnedCoins);
      setFirstTryCount(nextFirstTry);
      setWrongChoice(null);
      setMissesCurrent(0);
      setEliminated([]);
      setFeedback('');

      const nextStop = s.stopIdx + 1;
      stateRef.current = { ...s, mistakes:totalMistakes, stopIdx: nextStop, arrivedModal: false, completed: nextStop >= missions.length, firstTryCount: nextFirstTry, roundCoins: earnedCoins, missesCurrent: 0, eliminated: [] };
      if (nextStop >= missions.length) {
        sfx.playChest();
        setArrivedModal(false);
        setCompleted(true);
        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          addReward('driving', earnedCoins, 65);
          setFeedback(timedOut?'Hết giờ! '+mission.explanation:correctAnswerFeedback(s.missesCurrent) + mission.explanation);
          onSaveSession({
            mode: 'driving',
            subject: 0,
            correct: nextFirstTry,
            asked: missions.length,
            mistakes: totalMistakes,
            coins: earnedCoins,
            moves: movesRef.current,
            durationMs: Math.min(3600000, Date.now() - startAt.current),
          });
        }
      } else {
        setArrivedModal(false);
        setStopIdx(nextStop);
        ctrlRef.current?.setActiveStop(nextStop);
        showToast(timedOut?'Hết giờ! '+mission.explanation:correctAnswerFeedback(s.missesCurrent) + `Giao hàng thành công tại ${mission.stopName}! ${mission.explanation}`,1800);
      }
    },
    [missions, addReward, recordAttempt, onSaveSession]
  );

  const handleCameraGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
        handleAnswer(GESTURE_TO_OPTION[type],stopIdx);
      }
    },
    [handleAnswer,stopIdx]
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
    setShopNote(selectOrBuyCar(carId).message);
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
    setRoundCoins(0);
    setWrongChoice(null);
    setFeedback('');
    setCompleted(false);
    setRun((n) => n + 1);
  };

  const cameraDriving = camera.status === 'ready' && cameraPhase === 'drive';
  const delivered = Math.min(stopIdx + (completed ? 1 : 0), missions.length);
  const onRoad = !arrivedModal && !completed;

  // Keyboard players get the arrow-key tip once per device instead of a permanent hint chip.
  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover)').matches) return;
    try {
      if (window.localStorage.getItem('mm-hint-drive-keys') === '1') return;
      window.localStorage.setItem('mm-hint-drive-keys', '1');
    } catch {
      return;
    }
    showToast('Dùng phím mũi tên hoặc W A S D để lái xe.', 6000);
    // Shown once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hold = (throttle: number | undefined, steer: number | undefined) => ({
    onPointerDown: () => updateTouch(throttle, steer),
    onPointerUp: () => updateTouch(throttle === undefined ? undefined : 0, steer === undefined ? undefined : 0),
    onPointerLeave: () => updateTouch(throttle === undefined ? undefined : 0, steer === undefined ? undefined : 0),
    onPointerCancel: () => updateTouch(throttle === undefined ? undefined : 0, steer === undefined ? undefined : 0),
  });

  let sheet: ReactNode = null;
  if (arrivedModal && currentMission && !completed) {
    sheet = (
      <QuestionSheet
        tags={
          <Chip tone="info" icon={<IconPin size={16} />}>
            Đã tới {currentMission.stopName}
          </Chip>
        }
        question={currentMission.prompt}
            visual={currentMission.visual}
        onSpeak={() => speakQuestion(currentMission.prompt, [])}
        options={currentMission.options}
        camera={camera}
        wrongChoice={wrongChoice}
        eliminated={eliminated}
        timerKey={stopIdx} timerPaused={readingQuestion}
            onTimeout={()=>handleAnswer(-1,stopIdx)}
            onSelect={index=>handleAnswer(index,stopIdx)}
        feedback={feedback ? { tone: 'bad', text: feedback } : null}
      />
    );
  } else if (completed) {
    sheet = (
      <ActionSheet
        tone="reward"
        icon={<IconTrophy size={44} />}
        title="Tài xế siêu hạng!"
        text={`${feedback} Đã giao xong ${missions.length}/${missions.length} điểm an toàn, ${firstTryCount} câu đúng ngay lần đầu.`}
        actions={
          <>
            <Button variant="secondary" onClick={onBackToHub}>
              Về thành phố
            </Button>
            <Button size="lg" onClick={startNewRun}>
              Giao chuyến mới
            </Button>
          </>
        }
      />
    );
  }

  return (
    <PlayShell
      className="driving-page"
      label="Thành phố lái xe 3D"
      stageRef={stageRef}
      leave={{ kind: 'close', label: 'Về thành phố', onClick: onBackToHub }}
      progress={{
        value: delivered,
        max: missions.length,
        label: `Chuyến ${Math.min(stopIdx + 1, missions.length)} trên ${missions.length}`,
      }}
      coins={data.coins + (completed ? 0 : roundCoins)}
      camera={camera}
      cameraPhase={cameraPhase}
      toast={toast ? <Toast>{cleanText(toast)}</Toast> : undefined}
      hud={
        <>
          <Chip icon={<IconGauge size={20} />} aria-label={'Tốc độ ' + speedKmh + ' ki-lô-mét trên giờ'}>
            {speedKmh} km/h
          </Chip>
          <ChipButton
            icon={<IconCarArt size={22} body={hex(activeCar.bodyColor)} accent={hex(activeCar.accentColor)} />}
            aria-haspopup="dialog"
            onClick={() => {
              sfx.playPop();
              setShopNote('');
              setShowGarage(true);
            }}
          >
            Gara
          </ChipButton>
          {cameraDriving && onRoad && bodyDriving && (
            <Chip tone="good" icon={<IconWheel size={18} />}>
              Đang lái bằng tay
            </Chip>
          )}
          {!completed && currentMission && onRoad && (
            <>
              <span className="hud-break" />
              <div className="speech-bubble dest-line">
                <IconPin size={22} />
                <span>
                  <strong>{currentMission.stopName}</strong> — {currentMission.directionHint}
                </span>
              </div>
            </>
          )}
        </>
      }
      sheet={sheet}
    >
      {/* Touch steering and pedals while on the road */}
      {onRoad && (
        <div className="driving-controls-overlay">
          <div className="drive-group">
            <button type="button" className="drive-btn" aria-label="Rẽ trái" {...hold(undefined, 1)}>
              <IconArrowLeft size={32} />
            </button>
            <button type="button" className="drive-btn" aria-label="Rẽ phải" {...hold(undefined, -1)}>
              <IconArrowRight size={32} />
            </button>
          </div>
          <div className="drive-group">
            <button type="button" className="drive-btn" aria-label="Lùi xe" {...hold(-1, undefined)}>
              <IconArrowDown size={32} />
            </button>
            <button type="button" className="drive-btn gas" aria-label="Đạp ga tiến tới" {...hold(1, undefined)}>
              <IconArrowUp size={36} />
            </button>
          </div>
        </div>
      )}

      {showGarage && (
        <Sheet title="Gara xe" icon={<IconCar />} size="lg" onClose={() => setShowGarage(false)}>
          <p className="shop-wallet">
            <IconCoin size={22} /> Con đang có <strong>{data.coins} xu</strong>
          </p>
          <p className="shop-status" role="status">
            {shopNote}
          </p>
          <div className="shop-grid">
            {CAR_CATALOG.map((car) => {
              const owned = data.unlockedCars.includes(car.id);
              const selected = data.selectedCar === car.id;
              return (
                <button
                  key={car.id}
                  type="button"
                  className={'shop-item' + (selected ? ' is-selected' : '')}
                  aria-pressed={selected}
                  onClick={() => handleCarSelect(car.id)}
                >
                  <IconCarArt size={56} body={hex(car.bodyColor)} accent={hex(car.accentColor)} />
                  <strong>{car.name}</strong>
                  <span className="shop-state">
                    {selected ? (
                      <>
                        <IconCheck size={16} /> Đang lái
                      </>
                    ) : owned ? (
                      'Chọn xe'
                    ) : (
                      <>
                        <IconCoin size={18} /> {car.price} xu
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Sheet>
      )}
    </PlayShell>
  );
}
