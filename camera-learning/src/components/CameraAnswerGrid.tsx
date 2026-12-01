import type { CameraGesturesHandle } from '../vision/useCameraGestures';

const FINGER_HINTS = ['☝️ 1 ngón', '✌️ 2 ngón', '🤟 3 ngón', '🖖 4 ngón'];
const BODY_HINTS = ['🙋 Giơ tay trái', '🙋‍♀️ Giơ tay phải', '🙌 Giơ hai tay', '🙅 Bắt chéo tay'];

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
  const aim = camera.status === 'ready' && camera.tracking ? camera.aimIndex : null;
  const hints = camera.answerMode === 'body' ? BODY_HINTS : FINGER_HINTS;
  const prefix = THEME_PREFIX[theme];

  return (
    <div className={'answer-grid theme-' + theme}>
      {options.map((option, index) => {
        const isWrong = wrongChoice === index;
        const isEliminated = eliminated.includes(index);
        const isAiming = !isEliminated && aim === index;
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
                {isEliminated ? '✕ Đã loại' : isAiming ? `✨ Giữ yên… ${holdPct}%` : hints[index]}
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
