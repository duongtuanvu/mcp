import type { CameraGesturesHandle } from '../../vision/useCameraGestures';

export const POSE_LABELS: Record<string, string> = {
  LEFT_ARM_UP: 'Giơ tay trái',
  RIGHT_ARM_UP: 'Giơ tay phải',
  HANDS_UP: 'Giơ hai tay',
  CLAP: 'Vỗ tay',
  LEAN_LEFT: 'Nghiêng trái',
  LEAN_RIGHT: 'Nghiêng phải',
  PUNCH: 'Đấm thẳng',
  OPEN_CHEST: 'Mở rương',
};

const BODY_ANSWER_LABELS = ['tay trái', 'tay phải', 'hai tay', 'bắt chéo tay'];

export type CameraState = 'off' | 'starting' | 'ready' | 'tracking' | 'error';

/** One word for the camera tile's status ring. */
export function cameraState(camera: CameraGesturesHandle): CameraState {
  if (camera.status === 'error') return 'error';
  if (camera.status === 'off') return 'off';
  if (camera.status !== 'ready') return 'starting';
  return camera.tracking ? 'tracking' : 'ready';
}

export interface CoachLine {
  text: string;
  tone: 'info' | 'good' | 'warn' | 'bad';
}

/**
 * One short line that tells the child what the camera sees and what to do next.
 * Returns null while the camera is off (the child is playing by touch).
 */
export function coachLine(camera: CameraGesturesHandle, phase: string): CoachLine | null {
  if (camera.status === 'off') return null;
  if (camera.status === 'error') return { text: camera.message, tone: 'bad' };
  if (camera.status !== 'ready') return { text: camera.message, tone: 'info' };
  const body = camera.answerMode === 'body';

  if (phase === 'question') {
    if (body) {
      if (!camera.tracking)
        return { text: 'Đứng lùi lại 1,5–2 m để camera thấy rõ vai và hai cánh tay.', tone: 'warn' };
      if (camera.waitingRelease)
        return { text: 'Đã ghi nhận! Hạ tay xuống rồi làm động tác của đáp án con chọn.', tone: 'info' };
      if (camera.aimIndex === null)
        return { text: 'A: tay trái · B: tay phải · C: hai tay · D: bắt chéo tay.', tone: 'info' };
      return {
        text: `Đang chọn ${'ABCD'[camera.aimIndex]} (${BODY_ANSWER_LABELS[camera.aimIndex]}) — giữ yên nhé!`,
        tone: 'good',
      };
    }
    if (!camera.tracking)
      return { text: 'Đưa một bàn tay vào khung camera, các ngón hướng lên.', tone: 'warn' };
    if (camera.waitingRelease)
      return { text: 'Đáp án này vừa chọn rồi. Đổi số ngón tay để chọn đáp án khác.', tone: 'info' };
    if (camera.handCount === null || camera.handCount === 0)
      return { text: 'Đã thấy tay — duỗi 1 đến 4 ngón để chọn A, B, C, D.', tone: 'info' };
    const letter = 'ABCD'[camera.handCount - 1] || '?';
    return { text: `Đã thấy ${camera.handCount} ngón → đáp án ${letter}. Giữ yên nhé!`, tone: 'good' };
  }
  if (phase === 'dance') {
    if (!camera.tracking)
      return { text: 'Đứng lùi lại khoảng 1,5 m để camera thấy rõ vai và hai cánh tay.', tone: 'warn' };
    if (camera.detectedPose)
      return {
        text: `Camera thấy: ${POSE_LABELS[camera.detectedPose] || camera.detectedPose}. Giữ yên nhé!`,
        tone: 'good',
      };
    return { text: 'Đã thấy con rồi — làm theo động tác của siêu anh hùng nào!', tone: 'info' };
  }
  if (phase === 'drive') {
    if (!camera.tracking)
      return { text: 'Đứng lùi lại để camera thấy vai và hai tay, rồi cầm vô lăng tưởng tượng.', tone: 'warn' };
    return { text: 'Giơ hai tay như cầm vô lăng để xe chạy · nghiêng để rẽ · hạ tay để dừng.', tone: 'info' };
  }
  if (phase === 'attack') return { text: 'Co tay lại rồi đấm mạnh ra trước để tung chưởng!', tone: 'info' };
  if (phase === 'reward') return { text: 'Giơ cao cả hai tay để mở rương kho báu!', tone: 'info' };
  return null;
}
