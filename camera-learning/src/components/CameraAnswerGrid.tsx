import type { CameraGesturesHandle } from '../vision/useCameraGestures';
import { IconClose, IconFingers, IconPose, cx, type PoseName } from '../ui';

const FINGER_HINTS = ['1 ngón', '2 ngón', '3 ngón', '4 ngón'];
const BODY_HINTS = ['Tay trái', 'Tay phải', 'Hai tay', 'Bắt chéo'];
const BODY_POSES: PoseName[] = ['left', 'right', 'both', 'cross'];

/**
 * The four answer cards. Each shows its letter key, the answer text and — while the camera is on —
 * the gesture that picks it. The card being aimed at fills up as the child holds the gesture.
 */
export function CameraAnswerGrid({
  options,
  optionLabels,
  pictureChoices=false,
  camera,
  wrongChoice = null,
  eliminated = [],
  locked = false,
  onSelect,
}: {
  options: string[];
  optionLabels?: Record<string,string>;
  pictureChoices?: boolean;
  camera: CameraGesturesHandle;
  wrongChoice?: number | null;
  eliminated?: number[];
  locked?: boolean;
  onSelect: (index: number) => void;
}) {
  const aim = !locked && camera.status === 'ready' && camera.tracking ? camera.aimIndex : null;
  const body = camera.answerMode === 'body';
  const showGesture = camera.status !== 'off';
  const longest = options.reduce((max, o) => Math.max(max, o.length), 0);
  // Only very short choices use the compact single-row arrangement on phones.
  // Preserve the order, full text, gesture hints and handlers for every option.
  const shortChoices = options.length === 4 && options.every(o => o.trim().length > 0 && o.trim().length <= 5);

  return (
    <div className={cx('answer-grid', pictureChoices && 'answers-pictures', longest > 26 && 'answers-long', shortChoices && 'answers-short', showGesture && 'answers-with-gestures')} role="group" aria-label="Các đáp án">
      {options.map((option, index) => {
        const isEliminated = eliminated.includes(index);
        const isWrong = isEliminated && wrongChoice === index;
        const isAiming = !isEliminated && aim === index;
        const holdPct = isAiming ? Math.round((camera.holdProgress || 0) * 100) : 0;
        const hint = body ? BODY_HINTS[index] : FINGER_HINTS[index];

        return (
          <button
            key={index}
            type="button"
            disabled={locked || isEliminated}
            aria-label={optionLabels?.[option]?'ABCD'[index]+'. '+optionLabels[option]:undefined}
            className={cx(
              'answer',
              isWrong && 'answer-wrong',
              isAiming && 'answer-aiming',
              isEliminated && 'answer-eliminated',
              locked && 'answer-transition-locked'
            )}
            onClick={() => onSelect(index)}
          >
            {isAiming && <span className="answer-fill" style={{ width: holdPct + '%' }} aria-hidden="true" />}
            <span className="answer-letter" aria-hidden="true">
              {isEliminated ? <IconClose size={18} /> : 'ABCD'[index]}
            </span>
            <span className={cx('answer-text',pictureChoices&&'answer-picture')}>
              <span className="sr-only">{'ABCD'[index]}. </span>
              {option}
              {isEliminated && <span className="sr-only"> (đã loại)</span>}
            </span>
            {showGesture && !isEliminated && (
              <span className="answer-gesture" title={hint}>
                {body ? <IconPose pose={BODY_POSES[index]} size={26} /> : <IconFingers count={index + 1} size={30} />}
                <span className="answer-gesture-label">{isAiming ? holdPct + '%' : hint}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
