import type { ReactNode } from 'react';
import type { CameraGesturesHandle } from '../vision/useCameraGestures';

const POSE_LABELS: Record<string, string> = {
  LEFT_ARM_UP: '🙋‍♂️ Giơ tay trái',
  RIGHT_ARM_UP: '🙋‍♀️ Giơ tay phải',
  HANDS_UP: '🙌 Giơ hai tay',
  CLAP: '👏 Vỗ tay',
  LEAN_LEFT: '↙️ Nghiêng trái',
  LEAN_RIGHT: '↘️ Nghiêng phải',
  PUNCH: '🥊 Đấm thẳng',
  OPEN_CHEST: '🎁 Mở rương',
};

const BODY_ANSWER_LABELS = ['tay trái', 'tay phải', 'hai tay', 'bắt chéo tay'];

export function CameraConsoleBar({
  camera,
  phase,
  onExitLabel,
  onExit,
  extraButton,
}: {
  camera: CameraGesturesHandle;
  phase: string;
  onExitLabel?: string;
  onExit?: () => void;
  extraButton?: ReactNode;
}) {
  const body = camera.answerMode === 'body';
  const isPoseMode =
    phase === 'dance' || phase === 'attack' || phase === 'reward' || phase === 'drive' || body;

  const statusText = () => {
    if (camera.status !== 'ready') return camera.message;
    if (phase === 'question') {
      if (body) {
        if (!camera.tracking)
          return 'Đứng lùi lại ~1,5–2m để camera thấy rõ vai và hai cánh tay.';
        if (camera.waitingRelease)
          return 'Đã ghi nhận! Hạ tay xuống, rồi làm động tác của đáp án con muốn chọn.';
        if (camera.aimIndex === null)
          return 'A: giơ tay trái · B: giơ tay phải · C: giơ hai tay · D: bắt chéo tay trước ngực.';
        const pct = Math.round((camera.holdProgress || 0) * 100);
        return `Đang chọn ${'ABCD'[camera.aimIndex]} (${BODY_ANSWER_LABELS[camera.aimIndex]}) — giữ yên ${pct}%`;
      }
      if (!camera.tracking) return 'Đưa 1 bàn tay rõ nét vào khung camera, các ngón hướng lên.';
      if (camera.waitingRelease)
        return 'Đáp án này vừa chọn rồi. Đổi số ngón tay để chọn đáp án khác, hoặc nắm tay rồi giơ lại.';
      if (camera.handCount === null || camera.handCount === 0)
        return 'Đã thấy tay · Hãy duỗi 1–4 ngón để chọn A/B/C/D.';
      const letter = 'ABCD'[camera.handCount - 1] || '?';
      const pct = Math.round((camera.holdProgress || 0) * 100);
      return `Đã thấy ${camera.handCount} ngón → Đáp án ${letter} (giữ yên ${pct}%)`;
    }
    if (phase === 'dance') {
      if (!camera.tracking)
        return 'Đứng lùi lại cách camera ~1,5m để thấy rõ vai & hai cánh tay (Pose AI).';
      if (camera.detectedPose) {
        const label = POSE_LABELS[camera.detectedPose] || camera.detectedPose;
        const pct = Math.round((camera.holdProgress || 0) * 100);
        return `Nhận diện tư thế: ${label} (${pct}%)`;
      }
      return 'Đã thấy cơ thể · Hãy làm theo động tác của anh hùng 3D!';
    }
    if (phase === 'drive') {
      if (!camera.tracking) return 'Đứng lùi lại để camera thấy vai và hai tay, rồi cầm vô lăng tưởng tượng.';
      return 'Giơ hai tay như cầm vô lăng để xe chạy · nghiêng vô lăng để rẽ · hạ tay để dừng.';
    }
    if (phase === 'attack') return 'Co tay lại rồi đấm mạnh ra trước để tung tuyệt chiêu!';
    if (phase === 'reward') return 'Giơ cao cả hai tay để mở rương kho báu!';
    return 'Camera AI đang chờ tới lượt câu hỏi tiếp theo.';
  };

  return (
    <div className="game-controls camera-console">
      <div
        className="camera-monitor"
        aria-label="Camera xem trước để kiểm tra cử chỉ"
        onClick={!camera.cameraActive ? camera.start : undefined}
        title={!camera.cameraActive ? 'Nhấn để bật Camera AI' : 'Khung hình Camera AI'}
      >
        <video
          ref={camera.videoRef}
          className={'camera-preview-video' + (camera.facingMode === 'user' ? ' mirrored' : '')}
          autoPlay
          muted
          playsInline
          aria-label={'Hình ảnh ' + (camera.facingMode === 'user' ? 'camera trước' : 'camera sau')}
        />
        {!camera.cameraActive && (
          <span className="camera-preview-placeholder">
            📷
            <small>{isPoseMode ? 'Pose AI' : 'Camera AI'}</small>
          </span>
        )}
        {camera.cameraActive && <span className="camera-preview-live">● LIVE</span>}
        {camera.cameraActive && camera.handCount !== null && camera.handCount > 0 && (
          <span className="camera-preview-badge">
            🖐 {camera.handCount} → {'ABCD'[camera.handCount - 1] || '?'}
          </span>
        )}
        {camera.cameraActive && body && phase === 'question' && camera.aimIndex !== null && (
          <span className="camera-preview-badge">🙆 → {'ABCD'[camera.aimIndex]}</span>
        )}
        {camera.cameraActive && camera.detectedPose && (
          <span className="camera-preview-badge">
            {POSE_LABELS[camera.detectedPose] || camera.detectedPose}
          </span>
        )}
      </div>

      <div className="control-copy">
        <strong>
          📸 {camera.facingMode === 'user' ? 'Camera trước' : 'Camera sau'}:{' '}
          {camera.status === 'ready'
            ? `AI SẴN SÀNG · ${camera.fps} FPS`
            : camera.cameraActive
              ? 'ĐÃ BẬT · ĐANG TẢI AI'
              : camera.status === 'requesting'
                ? 'ĐANG XIN QUYỀN'
                : camera.status === 'error'
                  ? 'LỖI CAMERA'
                  : 'CHƯA BẬT'}
        </strong>
        <span aria-live="polite">{statusText()}</span>
        {camera.cameraActive && camera.holdProgress > 0 && (
          <div className="camera-hold-bar" aria-label="Tiến trình xác nhận cử chỉ">
            <div style={{ width: Math.round(camera.holdProgress * 100) + '%' }} />
          </div>
        )}
        {camera.lastGesture && (
          <span className="gesture-last">
            ✨ Xác nhận gần nhất:{' '}
            {POSE_LABELS[camera.lastGesture] || camera.lastGesture.replace('ANSWER_', 'Đáp án ')}
          </span>
        )}
      </div>

      <div className="control-actions">
        {extraButton}
        <button
          type="button"
          role="switch"
          aria-checked={body}
          aria-label="Chọn cách trả lời: ngón tay hoặc cả người"
          title="Ngón tay: đứng gần máy · Cả người: đứng xa, vận động nhiều hơn (hợp chiếu TV)"
          className="camera-facing-toggle answer-mode-toggle"
          onClick={camera.toggleAnswerMode}
        >
          <span className={!body ? 'active' : ''}>🖐 Ngón tay</span>
          <span className="camera-toggle-icon" aria-hidden="true">
            ⇄
          </span>
          <span className={body ? 'active' : ''}>🙆 Cả người</span>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={camera.facingMode === 'environment'}
          aria-label="Chuyển camera trước hoặc sau"
          className="camera-facing-toggle"
          onClick={camera.switchCamera}
        >
          <span className={camera.facingMode === 'user' ? 'active' : ''}>Trước</span>
          <span className="camera-toggle-icon" aria-hidden="true">
            ⇄
          </span>
          <span className={camera.facingMode === 'environment' ? 'active' : ''}>Sau</span>
        </button>
        {camera.status === 'off' || camera.status === 'error' ? (
          <button type="button" className="btn btn-primary" onClick={camera.start}>
            {camera.status === 'error' ? '↻ Thử lại Camera' : '● Bật Camera AI'}
          </button>
        ) : (
          <button type="button" className="btn btn-soft" onClick={camera.stop}>
            ■ Tắt Camera
          </button>
        )}
        {onExit && (
          <button type="button" className="btn btn-soft" onClick={onExit}>
            {onExitLabel || 'Về Thành Phố'}
          </button>
        )}
      </div>
    </div>
  );
}
