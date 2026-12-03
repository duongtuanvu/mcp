import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Profile } from '../types';
import { mountDanceScene, type DanceSceneController } from '../game/modes/dance/DanceScene';
import type { HeroAnimState } from '../game/character/HeroRig';
import { OUTFIT_CATALOG, useProgressionStore } from '../progression/progressionStore';
import {
  useCameraGestures,
  type DriveFrame,
  type GestureType,
} from '../vision/useCameraGestures';
import { useSettingsStore, type AnswerMode } from '../settings/settingsStore';
import { useProximity } from '../settings/playPause';
import { sfx } from '../game/soundEffects';
import { speak, stopSpeaking } from '../game/speech';
import {
  Button,
  Chip,
  IconBody,
  IconCamera,
  IconCheck,
  IconFingers,
  IconHand,
  IconInfo,
  IconPose,
  IconSkip,
  IconTrophy,
  IconWheel,
  ProgressBar,
} from '../ui';
import { PlayShell } from './play/PlayShell';
import { ActionSheet } from './play/QuestionSheet';

interface Step {
  id: string;
  kind: 'position' | 'gesture' | 'wheel';
  title: string;
  instruction: string;
  tip: string;
  /** Camera phase that recognises this step. */
  phase: string;
  mode?: AnswerMode;
  expect?: GestureType;
  anim: HeroAnimState;
  /** Counts towards the daily movement goal when done with the body. */
  move?: boolean;
}

const STEPS: Step[] = [
  {
    id: 'position',
    kind: 'position',
    title: 'Đứng vào khung hình',
    instruction: 'Lùi lại cho tới khi camera thấy rõ hai vai và hai cánh tay của con.',
    tip: 'Đặt máy ngang ngực, đứng cách khoảng 1,5 – 2 mét, bật đèn cho phòng đủ sáng.',
    phase: 'dance',
    anim: 'idle',
  },
  {
    id: 'fingers',
    kind: 'gesture',
    title: 'Giơ 2 ngón tay',
    instruction: 'Đưa một bàn tay ra trước camera, giơ 2 ngón và giữ yên nửa giây. Đó là đáp án B!',
    tip: 'Xoè rõ từng ngón, lòng bàn tay hướng về camera, bàn tay nằm trọn trong khung hình.',
    phase: 'question',
    mode: 'fingers',
    expect: 'ANSWER_B',
    anim: 'idle',
  },
  {
    id: 'left-arm',
    kind: 'gesture',
    title: 'Giơ tay trái lên cao',
    instruction: 'Giơ thẳng tay trái lên trời và giữ yên. Đứng xa cũng chọn được đáp án A!',
    tip: 'Giơ cao hơn vai, tay kia thả lỏng. Camera cần thấy cả hai vai.',
    phase: 'question',
    mode: 'body',
    expect: 'ANSWER_A',
    anim: 'dance_left',
    move: true,
  },
  {
    id: 'cross',
    kind: 'gesture',
    title: 'Bắt chéo hai tay trước ngực',
    instruction: 'Bắt chéo hai cánh tay thành chữ X trước ngực và giữ yên. Đó là đáp án D!',
    tip: 'Hai bàn tay đổi bên cho nhau: tay trái sang phải, tay phải sang trái.',
    phase: 'question',
    mode: 'body',
    expect: 'ANSWER_D',
    anim: 'dance_cross',
    move: true,
  },
  {
    id: 'punch',
    kind: 'gesture',
    title: 'Tung cú đấm',
    instruction: 'Co tay sát ngực rồi đấm thật nhanh sang ngang. Cú đấm này sẽ bắn chưởng vào quái vật!',
    tip: 'Phải co tay lại trước rồi mới đấm. Đấm sang ngang dễ nhận hơn đấm thẳng vào camera.',
    phase: 'attack',
    expect: 'PUNCH',
    anim: 'dance_punch',
    move: true,
  },
  {
    id: 'chest',
    kind: 'gesture',
    title: 'Giơ cao cả hai tay',
    instruction: 'Giơ cả hai tay lên trời và giữ yên một chút để mở rương kho báu!',
    tip: 'Hai tay đều cao hơn vai. Nếu tay vượt khỏi khung hình cũng không sao.',
    phase: 'reward',
    expect: 'OPEN_CHEST',
    anim: 'dance_both',
    move: true,
  },
  {
    id: 'wheel',
    kind: 'wheel',
    title: 'Cầm vô lăng lái xe',
    instruction: 'Giơ hai tay ngang ngực như cầm vô lăng, rồi nghiêng vô lăng sang trái và sang phải.',
    tip: 'Hai tay cách nhau một khoảng. Hạ một tay xuống, nâng tay kia lên để rẽ.',
    phase: 'drive',
    anim: 'idle',
    move: true,
  },
];

/** Picture of the gesture each step teaches. */
function stepIcon(id: string) {
  switch (id) {
    case 'fingers':
      return <IconFingers size={40} count={2} />;
    case 'left-arm':
      return <IconPose size={40} pose="left" />;
    case 'cross':
      return <IconPose size={40} pose="cross" />;
    case 'punch':
      return <IconPose size={40} pose="punch" />;
    case 'chest':
      return <IconPose size={40} pose="both" />;
    case 'wheel':
      return <IconWheel size={40} />;
    default:
      return <IconPose size={40} pose="stand" />;
  }
}

const TIP_AFTER_MS = 12000;
const REWARD_COINS = 20;

/**
 * First-play tutorial: a one-minute practice of every camera gesture before any score depends on
 * them. Each step can be skipped, and the whole tutorial can be left at any time.
 */
export function TutorialScreen({
  profile,
  onFinish,
}: {
  profile: Profile;
  /** Called when the child completes or skips the tutorial. */
  onFinish: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DanceSceneController | null>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);
  const movesRef = useRef(0);
  const passedRef = useRef<Record<string, boolean>>({});
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedOutfit = useProgressionStore((s) => s.data.selectedOutfit);
  const outfit = OUTFIT_CATALOG.find((o) => o.id === selectedOutfit) || OUTFIT_CATALOG[0];
  const setAnswerMode = useSettingsStore((s) => s.setAnswerMode);
  /** The steps switch the answer style to teach it; skipping must leave the family's choice alone. */
  const initialMode = useRef(useSettingsStore.getState().answerMode);
  const tooClose = useProximity((s) => s.tooClose);

  const [index, setIndex] = useState(0);
  const [success, setSuccess] = useState(false);
  const [showTip, setShowTip] = useState(false);
  const [dark, setDark] = useState(false);
  const [wheel, setWheel] = useState({ grip: false, left: false, right: false });

  const finished = index >= STEPS.length;
  const step = STEPS[Math.min(index, STEPS.length - 1)];
  const stateRef = useRef({ index, success, finished });
  stateRef.current = { index, success, finished };
  const wheelRef = useRef(wheel);
  wheelRef.current = wheel;

  useEffect(() => {
    if (!stageRef.current) return;
    const ctrl = mountDanceScene(stageRef.current, {
      suitColor: outfit.suitColor,
      capeColor: outfit.capeColor,
      gender: profile.gender,
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // Built once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Step done (or skipped): celebrate briefly, then show the next one. */
  const complete = useCallback((passed: boolean) => {
    const s = stateRef.current;
    if (s.success || s.finished) return;
    const current = STEPS[s.index];
    passedRef.current[current.id] = passed;
    if (passed) {
      if (current.move) movesRef.current += 1;
      sfx.playCorrect();
      ctrlRef.current?.triggerSuccessBurst();
      setSuccess(true);
      advanceTimer.current = setTimeout(() => {
        setSuccess(false);
        setIndex((i) => i + 1);
      }, 1100);
    } else {
      sfx.playPop();
      setIndex((i) => i + 1);
    }
  }, []);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      stopSpeaking();
    },
    []
  );

  const handleGesture = useCallback(
    (type: GestureType) => {
      const current = STEPS[stateRef.current.index];
      if (current?.kind === 'gesture' && type === current.expect) complete(true);
    },
    [complete]
  );

  const handleDriveFrame = useCallback(
    (frame: DriveFrame) => {
      const current = STEPS[stateRef.current.index];
      if (current?.kind !== 'wheel' || stateRef.current.success) return;
      const w = wheelRef.current;
      const next = {
        grip: w.grip || (frame.tracking && frame.throttle > 0.6),
        left: w.left || (frame.tracking && frame.steer > 0.5),
        right: w.right || (frame.tracking && frame.steer < -0.5),
      };
      if (next.grip !== w.grip || next.left !== w.left || next.right !== w.right) {
        wheelRef.current = next;
        setWheel(next);
        if (next.grip && next.left && next.right) complete(true);
        else sfx.playPop();
      }
    },
    [complete]
  );

  const camera = useCameraGestures(handleGesture, finished || success ? 'idle' : step.phase, {
    resetKey: index,
    onDriveFrame: handleDriveFrame,
  });
  const cameraReady = camera.status === 'ready';

  // Each step picks the answer style it teaches; the hero shows the pose; the title is read aloud.
  useEffect(() => {
    if (finished) {
      ctrlRef.current?.setPoseAnim('celebrate');
      sfx.playChest();
      return;
    }
    if (step.mode) setAnswerMode(step.mode);
    ctrlRef.current?.setPoseAnim(step.anim);
    setWheel({ grip: false, left: false, right: false });
    if (useSettingsStore.getState().speakQuestions) speak(step.title + '. ' + step.instruction, 'vi-VN');
  }, [index, finished, step, setAnswerMode]);

  // Offer the extra tip only after the child has really had time to try with a working camera.
  useEffect(() => {
    setShowTip(false);
    if (finished || !cameraReady) return;
    const tip = setTimeout(() => setShowTip(true), TIP_AFTER_MS);
    return () => clearTimeout(tip);
  }, [index, finished, cameraReady]);

  // Position step: the pose model must see the child, at a sensible distance, for a moment.
  useEffect(() => {
    if (finished || success || step.kind !== 'position') return;
    if (!cameraReady || !camera.tracking || tooClose) return;
    const timer = setTimeout(() => complete(true), 1200);
    return () => clearTimeout(timer);
  }, [finished, success, step.kind, cameraReady, camera.tracking, tooClose, complete]);

  // Lighting check: average brightness of a tiny copy of the frame, once a second, on-device.
  useEffect(() => {
    if (!camera.cameraActive) {
      setDark(false);
      return;
    }
    const timer = setInterval(() => {
      const video = camera.videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      const canvas = sampleRef.current || (sampleRef.current = document.createElement('canvas'));
      canvas.width = 32;
      canvas.height = 24;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      try {
        ctx.drawImage(video, 0, 0, 32, 24);
        const { data } = ctx.getImageData(0, 0, 32, 24);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4)
          sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        setDark(sum / (data.length / 4) < 55);
      } catch {
        /* reading pixels can fail on some devices; the check is optional */
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [camera.cameraActive, camera.videoRef]);

  const finish = (mode: AnswerMode | null) => {
    sfx.playPop();
    stopSpeaking();
    setAnswerMode(mode || initialMode.current);
    const store = useProgressionStore.getState();
    if (movesRef.current > 0) store.addMoves(movesRef.current);
    if (finished && earnedReward) store.addReward('arena', REWARD_COINS, 10);
    onFinish();
  };

  const earnedReward = Object.values(passedRef.current).filter(Boolean).length >= 3;
  const passedBody = passedRef.current['left-arm'] && passedRef.current['cross'];
  const passedFingers = passedRef.current['fingers'];
  const recommended: AnswerMode = passedBody && !passedFingers ? 'body' : 'fingers';

  const coins = useProgressionStore((s) => s.data.coins);

  let sheet: ReactNode;
  /** The camera prompt sheet has its own big button, so the corner tile would only repeat it. */
  let cameraTile = true;
  if (finished) {
    sheet = (
      <ActionSheet
        className="tutorial-finish"
        tone="reward"
        icon={<IconTrophy size={44} />}
        title={`Con đã sẵn sàng!${earnedReward ? ` +${REWARD_COINS} xu thưởng` : ''}`}
        text="Con muốn chọn đáp án bằng cách nào? Đổi lại được bất cứ lúc nào trong Cài đặt."
        actions={
          <>
            <Button
              variant={recommended === 'fingers' ? 'primary' : 'secondary'}
              icon={<IconHand size={22} />}
              onClick={() => finish('fingers')}
            >
              Ngón tay — đứng gần máy
            </Button>
            <Button
              variant={recommended === 'body' ? 'primary' : 'secondary'}
              icon={<IconBody size={22} />}
              onClick={() => finish('body')}
            >
              Cả người — đứng xa
            </Button>
          </>
        }
      />
    );
  } else if (!camera.cameraActive && camera.status !== 'requesting') {
    cameraTile = false;
    sheet = (
      <ActionSheet
        icon={<IconCamera size={40} />}
        title="Bật camera để tập cử chỉ nhé!"
        text={
          'Hình ảnh chỉ được xử lý ngay trên máy này, không gửi đi đâu.' +
          (camera.status === 'error' ? ' ' + camera.message : '')
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => finish(null)}>
              Chơi bằng chạm
            </Button>
            <Button size="lg" pulse icon={<IconCamera size={22} />} onClick={camera.start} className="tutorial-camera">
              Bật camera
            </Button>
          </>
        }
      />
    );
  } else {
    const hint = !cameraReady
      ? 'Đang khởi động camera và AI…'
      : dark
        ? 'Phòng hơi tối — bật thêm đèn để camera nhìn rõ con hơn.'
        : tooClose
          ? 'Con đứng gần quá, lùi lại 2 bước nhé.'
          : showTip
            ? 'Mẹo: ' + step.tip
            : step.kind === 'position' && camera.tracking
              ? 'Camera thấy con rồi, đứng yên một chút…'
              : 'Làm theo siêu anh hùng nào!';
    sheet = (
      <div className={'tutorial-sheet asheet' + (success ? ' asheet-good' : '')}>
        <div className="asheet-main">
          <span className="asheet-icon">{success ? <IconCheck size={40} /> : stepIcon(step.id)}</span>
          <div className="asheet-copy">
            <span className="eyebrow">
              Bước {index + 1} / {STEPS.length}
            </span>
            <h2 className="asheet-title tutorial-title" role="status">
              {success ? 'Tuyệt vời! Camera đã nhận ra rồi!' : step.title}
            </h2>
            {!success && <p className="asheet-text tutorial-instruction">{step.instruction}</p>}
          </div>
          {!success && (
            <div className="asheet-actions">
              <Button
                variant="ghost"
                size="sm"
                icon={<IconSkip size={18} />}
                onClick={() => complete(false)}
                className="tutorial-skip"
              >
                Bỏ qua bước này
              </Button>
            </div>
          )}
        </div>
        {!success && step.kind === 'wheel' && (
          <div className="tutorial-checks">
            {(
              [
                ['grip', 'Cầm vô lăng'],
                ['left', 'Rẽ trái'],
                ['right', 'Rẽ phải'],
              ] as const
            ).map(([key, label]) => (
              <Chip key={key} tone={wheel[key] ? 'good' : 'neutral'} icon={wheel[key] ? <IconCheck size={16} /> : undefined}>
                {label}
              </Chip>
            ))}
          </div>
        )}
        {!success && camera.holdProgress > 0 && (
          <ProgressBar
            className="hold-bar"
            tone="blue"
            value={Math.round(camera.holdProgress * 100)}
            label="Đang giữ cử chỉ"
          />
        )}
        {!success && (
          <p className={'coach-line tutorial-hint' + (dark || tooClose ? ' coach-warn' : '')} role="status">
            <IconInfo size={18} />
            <span>{hint}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <PlayShell
      className="tutorial-page"
      label="Màn tập cử chỉ"
      stageRef={stageRef}
      leave={{ kind: 'close', label: 'Bỏ qua hướng dẫn', onClick: () => finish(null) }}
      progress={{
        value: Math.min(index, STEPS.length),
        max: STEPS.length,
        label: `Bước ${Math.min(index + 1, STEPS.length)} trên ${STEPS.length}`,
      }}
      coins={coins}
      camera={camera}
      cameraTile={cameraTile}
      cameraPhase={finished ? 'complete' : step.phase}
      showCoach={false}
      sheet={sheet}
    />
  );
}
