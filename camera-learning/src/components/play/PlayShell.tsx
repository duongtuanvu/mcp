import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CameraGesturesHandle } from '../../vision/useCameraGestures';
import { sfx } from '../../game/soundEffects';
import {
  Chip,
  IconBack,
  IconButton,
  IconCamera,
  IconClose,
  IconCoin,
  IconGear,
  IconWarning,
  ProgressBar,
  cx,
} from '../../ui';
import { CameraPip } from './CameraPip';
import { SettingsSheet } from './SettingsSheet';
import { coachLine } from './coach';
import { useTvMode } from './useTvMode';

export interface ShellProgress {
  /** Steps finished so far. */
  value: number;
  max: number;
  /** Spoken label, e.g. "Câu 2 trên 5". */
  label: string;
}

/** Coin counter that gives a small bump whenever the amount grows. */
export function CoinCounter({ coins }: { coins: number }) {
  const prev = useRef(coins);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (coins > prev.current) setBump((n) => n + 1);
    prev.current = coins;
  }, [coins]);
  return (
    <Chip
      key={bump}
      tone="reward"
      className={'coin-counter' + (bump ? ' is-bump' : '')}
      icon={<IconCoin size={22} />}
    >
      {coins}
      <span className="sr-only"> xu</span>
    </Chip>
  );
}

/**
 * Shared frame for every play screen: one top bar (leave · progress · coins · settings), the 3D
 * viewport with its HUD chips and the camera tile, and a bottom sheet for the question or action.
 */
export function PlayShell({
  className,
  label,
  stageRef,
  leave,
  progress,
  coins,
  trailing,
  camera,
  cameraTile = true,
  cameraPhase = 'idle',
  onOpenTutorial,
  showCoach = true,
  hud,
  sheet,
  toast,
  children,
}: {
  className?: string;
  /** Accessible name of the 3D viewport. */
  label: string;
  stageRef: RefObject<HTMLDivElement | null>;
  leave: { kind: 'close' | 'back'; label: string; onClick: () => void };
  progress?: ShellProgress;
  coins?: number;
  /** Extra top-bar items (the city shows level, goal and wardrobe here). */
  trailing?: ReactNode;
  camera?: CameraGesturesHandle;
  /** Hide the corner camera tile while a sheet already offers the camera button. */
  cameraTile?: boolean;
  cameraPhase?: string;
  onOpenTutorial?: () => void;
  /** The tutorial writes its own guidance line, so it turns the shared coach line off. */
  showCoach?: boolean;
  /** Short message floating under the top bar (also above open sheets). */
  toast?: ReactNode;
  /** Compact stat chips in the top-left corner of the viewport. */
  hud?: ReactNode;
  /** Question / action sheet. */
  sheet?: ReactNode;
  /** Other viewport overlays (speech bubble, touch controls, toasts). */
  children?: ReactNode;
}) {
  // Theme is presentation only: all camera state, controls and game rules stay in their screens.
  const theme = className?.split(' ').find(name => ['hub-page', 'arena-page', 'builder-page', 'dance-page', 'driving-page', 'tutorial-page', 'adventure-mode-page'].includes(name));
  const themeTitles: Record<string, string> = {
    'arena-page': 'Đấu trường quái vật',
    'builder-page': 'Khu xây dựng',
    'dance-page': 'Sân khấu nhảy',
    'driving-page': 'Thành phố lái xe',
    'tutorial-page': 'Tập cử chỉ',
    'adventure-mode-page': label,
  };
  const modeTitle = theme ? themeTitles[theme] : undefined;
  const compactLesson = Boolean(modeTitle);
  const pageRef = useRef<HTMLElement>(null);
  const { tvMode, toggleTvMode } = useTvMode(pageRef);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const coach = camera && showCoach ? coachLine(camera, cameraPhase) : null;
  const coachNode = coach && (
    <p className={cx('coach-line', 'coach-' + coach.tone, !sheet && 'coach-float')} aria-live="polite">
      {coach.tone === 'bad' ? <IconWarning size={18} /> : <IconCamera size={18} />}
      <span>{coach.text}</span>
    </p>
  );

  return (
    <main ref={pageRef} className={cx('lesson', theme && 'premium-play', tvMode && 'tv-mode', className)}>
      <header className="lesson-top">
        <IconButton label={leave.label} onClick={leave.onClick} className="lesson-leave">
          {leave.kind === 'close' ? <IconClose size={28} /> : <IconBack size={28} />}
        </IconButton>
        <div className={cx("lesson-top-mid", modeTitle && "has-mode-title")}>
          {modeTitle && <span className="premium-mode-title">{modeTitle}</span>}
          {progress && (
            <ProgressBar value={progress.value} max={progress.max} label={progress.label} />
          )}
        </div>
        <div className="lesson-top-end">
          {coins !== undefined && <CoinCounter coins={coins} />}
          {trailing}
          <IconButton
            label="Cài đặt"
            className="lesson-gear"
            aria-haspopup="dialog"
            onClick={() => {
              sfx.playPop();
              setSettingsOpen(true);
            }}
          >
            <IconGear size={26} />
          </IconButton>
        </div>
      </header>

      <div className={cx('lesson-body', sheet ? 'has-sheet' : null, compactLesson && 'compact-lesson-body')}>
        <section className="game-viewport" aria-label={label}>
          <div className="phaser-stage" ref={stageRef} />
          {hud && <div className="lesson-hud">{hud}</div>}
          {camera && <CameraPip camera={camera} phase={cameraPhase} hidden={!cameraTile} />}
          {children}
          {!sheet && coachNode}
        </section>
        {sheet && (
          <div className="lesson-sheet">
            {coachNode}
            {sheet}
          </div>
        )}
      </div>

      {toast && <div className="lesson-toast">{toast}</div>}

      {settingsOpen && (
        <SettingsSheet
          camera={camera}
          tvMode={tvMode}
          onToggleTv={() => void toggleTvMode()}
          onOpenTutorial={onOpenTutorial}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}
