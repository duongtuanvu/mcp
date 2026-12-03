import type { CameraGesturesHandle } from '../../vision/useCameraGestures';
import { IconCameraOff, IconWarning } from '../../ui';
import { cameraState, POSE_LABELS } from './coach';

const STATE_LABEL = {
  off: 'Camera đang tắt',
  starting: 'Camera đang khởi động',
  ready: 'Camera sẵn sàng',
  tracking: 'Camera đang thấy con',
  error: 'Camera gặp lỗi',
} as const;

/**
 * Picture-in-picture camera tile. The <video> stays mounted the whole time (iOS needs a visible
 * element, and the tutorial samples it for the lighting check); the ring colour shows the state.
 */
export function CameraPip({ camera, phase, hidden = false }: { camera: CameraGesturesHandle; phase: string; hidden?: boolean }) {
  const state = cameraState(camera);
  const body = camera.answerMode === 'body';
  let badge = '';
  if (camera.cameraActive) {
    if (phase === 'question') {
      if (body && camera.aimIndex !== null) badge = 'ABCD'[camera.aimIndex];
      else if (!body && camera.handCount) badge = 'ABCD'[camera.handCount - 1] || '';
    } else if (camera.detectedPose) badge = POSE_LABELS[camera.detectedPose] || '';
  }

  return (
    <div className={'cam-pip is-' + state + (camera.cameraActive ? '' : ' is-idle') + (hidden ? ' is-hidden' : '')} data-state={state} inert={hidden || undefined}>
      <video
        ref={camera.videoRef}
        className={'cam-pip-video' + (camera.facingMode === 'user' ? ' mirrored' : '')}
        autoPlay
        muted
        playsInline
        aria-label={'Hình ảnh ' + (camera.facingMode === 'user' ? 'camera trước' : 'camera sau')}
      />
      {!camera.cameraActive && (
        <button
          type="button"
          className="cam-pip-off"
          onClick={camera.start}
          disabled={state === 'starting'}
          aria-label={state === 'error' ? 'Thử lại camera' : 'Bật camera'}
        >
          {state === 'starting' ? (
            <span className="ui-loader cam-pip-loader" />
          ) : state === 'error' ? (
            <IconWarning size={22} />
          ) : (
            <IconCameraOff size={22} />
          )}
          <span className="cam-pip-off-label">
            {state === 'starting' ? 'Đang bật…' : state === 'error' ? 'Thử lại' : 'Bật camera'}
          </span>
        </button>
      )}
      {badge && <span className="cam-pip-badge">{badge}</span>}
      <span className="sr-only" role="status">
        {STATE_LABEL[state]}
      </span>
    </div>
  );
}
