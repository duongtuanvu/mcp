import {isPlayPaused,isTooClose} from '../settings/playPause';
import {movementMissions} from '../game/movementMath.mjs';
import type {Question} from '../types';
import {recordModeAttempt} from '../progression/progressionStore';
import { avatarIndexOf } from './avatars';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Profile, SessionStats } from '../types';
import { generateBuilderMissions } from '../learning/learningEngine.mjs';
import { wrongFeedback } from '../learning/hints.mjs';
import { answerCoins, correctAnswerFeedback } from '../game/rules.mjs';
import {
  mountBuilderScene,
  type BuilderSceneController,
} from '../game/modes/builder/BuilderScene';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import { useCameraGestures, type GestureType } from '../vision/useCameraGestures';
import { useSettingsStore } from '../settings/settingsStore';
import {useMovementSpeech} from './useMovementSpeech';
import { sfx } from '../game/soundEffects';
import { speakQuestion } from '../game/speech';
import { Banner, Button, Chip, ChipButton, IconCheck, IconHouse, IconPalette } from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet, QuestionSheet } from './play/QuestionSheet';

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
  focusQuestions=[],
}: {
  profile: Profile;
  onBackToHub: () => void;
  onSaveSession: (stats: SessionStats) => void;
  focusQuestions?: Question[];
}) {
  // Fresh numbers every time the child enters the building site.
  const missions = useMemo(
    () => movementMissions(generateBuilderMissions(profile.grade, 'medium'),profile.grade),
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
  const [roundCoins, setRoundCoins] = useState(0);
  const [feedback, setFeedback] = useState('');
  /** Whether `feedback` praises a right answer (green) or explains a wrong one (red). */
  const [feedbackGood, setFeedbackGood] = useState(false);
  const [paintOpen, setPaintOpen] = useState(false);
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);
  const [houseName, setHouseName] = useState(`Ngôi nhà Lớp ${profile.grade} của ${profile.name}`);
  const [savedNotice, setSavedNotice] = useState(false);

  // Refs to avoid stale closures in camera gesture callbacks
  const stateRef = useRef({ stepIndex, completed, missesCurrent, eliminated, firstTryCount, mistakes, roundCoins });
  stateRef.current = { stepIndex, completed, missesCurrent, eliminated, firstTryCount, mistakes, roundCoins };

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountBuilderScene(stageRef.current, {
      suitColor: activeOutfit.suitColor,
      capeColor: activeOutfit.capeColor,
      gender: profile.gender,
      avatar: avatarIndexOf(profile),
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
  const readingQuestion=useMovementSpeech(!completed,currentMission?.prompt);

  const handleChoose = useCallback(
    (idx: number, expected?: number) => {
      const s = stateRef.current;
      if(expected!==undefined&&expected!==s.stepIndex)return;
      const mission = missions[s.stepIndex];
      if (isPlayPaused()||isTooClose()||s.completed || !mission || s.eliminated.includes(idx)) return;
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
        setFeedbackGood(false);
        setFeedback(wrongFeedback({ ...mission, subject: 0 }, s.missesCurrent + 1));
        return;
      }

      if(timedOut)sfx.playWrong();else sfx.playCorrect();
      if (firstAttempt) recordModeAttempt(mission,0,true);
      const nextFirstTry = s.firstTryCount + (firstAttempt ? 1 : 0);
      const earnedCoins = s.roundCoins + (timedOut?0:answerCoins(s.missesCurrent));
      setRoundCoins(earnedCoins);
      setFirstTryCount(nextFirstTry);
      setWrongChoice(null);
      setMissesCurrent(0);
      setEliminated([]);
      setFeedbackGood(!timedOut);

      const nextStageCount = s.stepIndex + 1;
      stateRef.current = { ...s, mistakes:totalMistakes, stepIndex: nextStageCount, completed: nextStageCount >= missions.length, firstTryCount: nextFirstTry, roundCoins: earnedCoins, missesCurrent: 0, eliminated: [] };
      ctrlRef.current?.setStageCompleted(nextStageCount);

      if (nextStageCount >= missions.length) {
        sfx.playChest();
        ctrlRef.current?.celebrate();
        setCompleted(true);
        if (!sessionSavedRef.current) {
          sessionSavedRef.current = true;
          addReward('builder', earnedCoins, 60);
          setFeedback(
            (timedOut?'Hết giờ! ':firstAttempt ? 'Xuất sắc! ' : correctAnswerFeedback(s.missesCurrent)) +
            `Ngôi nhà đã hoàn thiện: +${earnedCoins} xu và +60 XP kiến trúc sư.`
          );
          onSaveSession({
            mode: 'builder',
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
        setFeedback(timedOut?'Hết giờ! '+mission.explanation:correctAnswerFeedback(s.missesCurrent) + mission.explanation);
        setStepIndex(nextStageCount);
      }
    },
    [missions, addReward, recordAttempt, onSaveSession]
  );

  const handleCameraGesture = useCallback(
    (type: GestureType) => {
      if (type in GESTURE_TO_OPTION) {
        if (useSettingsStore.getState().answerMode === 'body') movesRef.current += 1;
        handleChoose(GESTURE_TO_OPTION[type],stepIndex);
      }
    },
    [handleChoose,stepIndex]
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

  const done = Math.min(stepIndex + (completed ? 1 : 0), missions.length);

  const swatches = (
    <div className="paint-swatches">
      <div className="paint-row" role="radiogroup" aria-label="Màu tường">
        <span className="paint-label">Tường</span>
        {WALL_COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            role="radio"
            aria-checked={wallHex === c.hex}
            className="color-dot"
            title={c.name}
            aria-label={'Sơn tường màu ' + c.name}
            onClick={() => applyColors(c.hex, roofHex)}
          >
            <span style={{ background: c.hex }} />
          </button>
        ))}
      </div>
      <div className="paint-row" role="radiogroup" aria-label="Màu mái">
        <span className="paint-label">Mái</span>
        {ROOF_COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            role="radio"
            aria-checked={roofHex === c.hex}
            className="color-dot"
            title={c.name}
            aria-label={'Sơn mái màu ' + c.name}
            onClick={() => applyColors(wallHex, c.hex)}
          >
            <span style={{ background: c.hex }} />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <PlayShell
      className="builder-page"
      label="Công trường xây dựng 3D"
      stageRef={stageRef}
      leave={{ kind: 'close', label: 'Về thành phố', onClick: onBackToHub }}
      progress={{ value: done, max: missions.length, label: `Bước ${Math.min(stepIndex + 1, missions.length)} trên ${missions.length}` }}
      coins={data.coins + (completed ? 0 : roundCoins)}
      camera={camera}
      cameraPhase={completed ? 'complete' : 'question'}
      hud={
        !completed ? (
          <>
            <ChipButton
              icon={<IconPalette size={20} />}
              aria-expanded={paintOpen}
              onClick={() => {
                sfx.playPop();
                setPaintOpen((v) => !v);
              }}
            >
              Màu sơn
            </ChipButton>
            {paintOpen && (
              <>
                <span className="hud-break" />
                <div className="paint-pop">{swatches}</div>
              </>
            )}
          </>
        ) : undefined
      }
      sheet={
        !completed && currentMission ? (
          <QuestionSheet
            tags={
              <Chip tone="info" icon={<IconHouse size={16} />}>
                {currentMission.stageTitle}
              </Chip>
            }
            question={currentMission.prompt}
            visual={currentMission.visual}
            onSpeak={() => speakQuestion(currentMission.prompt, [])}
            options={currentMission.options}
            camera={camera}
            wrongChoice={wrongChoice}
            eliminated={eliminated}
            timerKey={stepIndex} timerPaused={readingQuestion}
            onTimeout={()=>handleChoose(-1,stepIndex)}
            onSelect={index=>handleChoose(index,stepIndex)}
            feedback={feedback ? { tone: feedbackGood ? 'good' : 'bad', text: feedback } : null}
          />
        ) : (
          <ActionSheet
            className="builder-complete-box"
            tone="reward"
            icon={<IconHouse size={40} />}
            title={feedback}
            actions={
              savedNotice ? (
                <Button size="lg" onClick={onBackToHub}>
                  Về thành phố
                </Button>
              ) : (
                <>
                  <Button variant="ghost" onClick={onBackToHub}>
                    Về thành phố
                  </Button>
                  <Button size="lg" onClick={handleSaveHouse}>
                    Lưu công trình
                  </Button>
                </>
              )
            }
          >
            {savedNotice ? (
              <Banner tone="good" icon={<IconCheck />}>
                Đã lưu vào thành phố!
              </Banner>
            ) : (
              <div className="builder-save-row">
                <label className="ui-field builder-name">
                  <span className="ui-field-label">Tên ngôi nhà</span>
                  <input
                    className="ui-input"
                    value={houseName}
                    maxLength={40}
                    onChange={(e) => setHouseName(e.target.value)}
                    placeholder="Đặt tên ngôi nhà của bé…"
                  />
                </label>
                {swatches}
              </div>
            )}
          </ActionSheet>
        )
      }
    />
  );
}
