import { useState } from 'react';
import type { CameraGesturesHandle } from '../../vision/useCameraGestures';
import { useSettingsStore, type AnswerMode } from '../../settings/settingsStore';
import { sfx } from '../../game/soundEffects';
import { speechSupported, stopSpeaking } from '../../game/speech';
import {
  Button,
  IconBody,
  IconCamera,
  IconFullscreen,
  IconFullscreenExit,
  IconGear,
  IconHand,
  IconMusic,
  IconSpeaker,
  IconSpeech,
  Segmented,
  Sheet,
  Switch,
} from '../../ui';

const CAMERA_HINT = {
  off: 'Đang tắt — bé chọn đáp án bằng cách chạm',
  requesting: 'Đang xin quyền camera…',
  loading: 'Đang tải nhận diện cử chỉ…',
  ready: 'Đang bật — hình ảnh chỉ xử lý trên máy này',
  error: 'Camera gặp lỗi — tắt rồi bật lại để thử lại',
} as const;

/**
 * The one place for device settings while playing: sound, speech, music, camera, answer style,
 * fullscreen. Everything that used to be a pill in a toolbar or a button under the game lives here.
 */
export function SettingsSheet({
  camera,
  tvMode,
  onToggleTv,
  onOpenTutorial,
  onClose,
}: {
  /** Screens without a camera (the city) omit it; the camera rows are then hidden. */
  camera?: CameraGesturesHandle;
  tvMode: boolean;
  onToggleTv: () => void;
  onOpenTutorial?: () => void;
  onClose: () => void;
}) {
  const [muted, setMuted] = useState(() => sfx.muted);
  const speakOn = useSettingsStore((s) => s.speakQuestions);
  const toggleSpeak = useSettingsStore((s) => s.toggleSpeak);
  const musicOn = useSettingsStore((s) => s.music);
  const toggleMusic = useSettingsStore((s) => s.toggleMusic);
  const answerMode = useSettingsStore((s) => s.answerMode);
  const setAnswerMode = useSettingsStore((s) => s.setAnswerMode);

  return (
    <Sheet title="Cài đặt" icon={<IconGear />} onClose={onClose} className="settings-sheet">
      <div className="settings-group">
        <Switch
          label="Âm thanh"
          hint="Tiếng hiệu ứng khi chơi"
          icon={<IconSpeaker size={20} />}
          checked={!muted}
          onChange={() => setMuted(sfx.toggleMute())}
        />
        {speechSupported() && (
          <Switch
            label="Đọc câu hỏi"
            hint="Tự đọc to câu hỏi và các đáp án"
            icon={<IconSpeech size={20} />}
            checked={speakOn}
            onChange={() => {
              if (!toggleSpeak()) stopSpeaking();
            }}
          />
        )}
        <Switch
          label="Nhạc nhảy"
          hint="Nhạc nền ở Sân khấu nhảy"
          icon={<IconMusic size={20} />}
          checked={musicOn}
          onChange={() => void toggleMusic()}
        />
        {camera && (
          <Switch
            label="Camera AI"
            hint={CAMERA_HINT[camera.status]}
            icon={<IconCamera size={20} />}
            checked={camera.status !== 'off'}
            onChange={(on) => (on ? camera.start() : camera.stop())}
          />
        )}
      </div>

      <div className="settings-group settings-fields">
        <Segmented<AnswerMode>
          label="Kiểu trả lời"
          value={answerMode}
          onChange={setAnswerMode}
          options={[
            { value: 'fingers', label: 'Ngón tay', icon: <IconHand size={20} /> },
            { value: 'body', label: 'Cả người', icon: <IconBody size={20} /> },
          ]}
        />
        {camera && (
          <Segmented<'user' | 'environment'>
            label="Camera"
            value={camera.facingMode}
            onChange={(next) => {
              if (next !== camera.facingMode) camera.switchCamera();
            }}
            options={[
              { value: 'user', label: 'Trước' },
              { value: 'environment', label: 'Sau' },
            ]}
          />
        )}
      </div>

      <div className="settings-actions">
        <Button
          variant="secondary"
          wide
          icon={tvMode ? <IconFullscreenExit size={20} /> : <IconFullscreen size={20} />}
          onClick={() => {
            onClose();
            onToggleTv();
          }}
        >
          {tvMode ? 'Thoát toàn màn hình' : 'Toàn màn hình / chế độ TV'}
        </Button>
        {onOpenTutorial && (
          <button
            type="button"
            className="ui-link"
            onClick={() => {
              sfx.playPop();
              onClose();
              onOpenTutorial();
            }}
          >
            Tập cử chỉ lại
          </button>
        )}
      </div>
    </Sheet>
  );
}
