import type { CameraGesturesHandle } from '../vision/useCameraGestures';

const FINGER_ICONS = ['☝️ 1 ngón', '✌️ 2 ngón', '🤟 3 ngón', '🖖 4 ngón'];

export type AnswerTheme = 'bricks' | 'crates' | 'dance-quiz' | 'arena';

const THEME_PREFIX: Record<AnswerTheme, string> = {
  bricks: '🧱',
  crates: '📦',
  'dance-quiz': '🎵',
  arena: '',
};

export function CameraAnswerGrid({
  options,
  camera,
  theme = 'arena',
  wrongChoice = null,
  eliminated = [],
  onSelect,
}: {
  options: string[];
  camera: CameraGesturesHandle;
  theme?: AnswerTheme;
  wrongChoice?: number | null;
  eliminated?: number[];
  onSelect: (index: number) => void;
}) {
  const activeHandChoice =
    camera.status === 'ready' &&
    camera.tracking &&
    !camera.waitingRelease &&
    camera.handCount &&
    camera.handCount >= 1 &&
    camera.handCount <= 4
      ? camera.handCount - 1
      : null;

  const prefix = THEME_PREFIX[theme];

  return (
    <div className={'answer-grid theme-' + theme}>
      {options.map((option, index) => {
        const isWrong = wrongChoice === index;
        const isEliminated = eliminated.includes(index);
        const isAiming = !isEliminated && activeHandChoice === index;
        const holdPct = isAiming ? Math.round((camera.holdProgress || 0) * 100) : 0;

        return (
          <button
            key={index}
            type="button"
            disabled={isEliminated}
            className={
              'answer answer-color-' +
              index +
              ' answer-theme-' +
              theme +
              (isWrong ? ' answer-wrong' : '') +
              (isAiming ? ' answer-aiming' : '') +
              (isEliminated ? ' answer-eliminated' : '')
            }
            onClick={() => onSelect(index)}
          >
            <span className="answer-letter">{'ABCD'[index]}</span>
            <span className="answer-content">
              <span className="answer-text">
                {prefix ? `${prefix} ` : ''}
                {option}
              </span>
              <span className="answer-finger-hint">
                {isEliminated
                  ? '✕ Đã loại'
                  : isAiming
                    ? `✨ Đang chọn ${holdPct}%…`
                    : FINGER_ICONS[index]}
              </span>
              {isAiming && (
                <span className="answer-hold-track" aria-hidden="true">
                  <span className="answer-hold-fill" style={{ width: holdPct + '%' }} />
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
