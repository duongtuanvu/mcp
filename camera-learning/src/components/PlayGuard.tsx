import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Profile } from '../types';
import { useProgressionStore } from '../progression/progressionStore';
import { useWakeLock } from '../hooks/useWakeLock';
import { sfx } from '../game/soundEffects';
import { stopSpeaking } from '../game/speech';
import { setPlayPaused, useProximity } from '../settings/playPause';
import { speak } from '../game/speech';
import { useSettingsStore } from '../settings/settingsStore';

const BREAK_SECONDS = 30;
const EXTRA_MINUTES = 10;

function localDay() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function readNumber(key: string): number {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/** Something a parent can do in their head but a young child cannot guess quickly. */
function makeGate() {
  const a = 6 + Math.floor(Math.random() * 4),
    b = 12 + Math.floor(Math.random() * 7);
  return { text: `${a} × ${b}`, answer: a * b };
}

/**
 * Wraps every play screen (city hub + all game modes) for one child:
 *  - keeps the screen awake while the child plays hands-free,
 *  - shows the "clear the floor" safety check once a day,
 *  - reminds the child to rest after `breakEveryMin` minutes of continuous play,
 *  - enforces the parent's daily limit (`dailyLimitMin`), counting time from other devices too.
 * The game underneath stays mounted while an overlay is shown, so no progress is lost.
 */
export function PlayGuard({
  profile,
  onExit,
  notice,
  children,
}: {
  profile: Profile;
  onExit: () => void;
  /** Short celebration text (goal reached, new sticker) shown on top of whatever is playing. */
  notice?: string;
  children: ReactNode;
}) {
  const day = useMemo(localDay, []);
  const timeKey = 'mm-playtime:' + profile.id + ':' + day;
  const safetyKey = 'mm-safety-ok:' + day;
  const extraKey = 'mm-extra-min:' + profile.id + ':' + day;

  const serverMs = useProgressionStore((s) => s.playedTodayServerMs);
  const tooClose = useProximity((s) => s.tooClose);
  const [safetyOk, setSafetyOk] = useState(() => {
    try {
      return window.localStorage.getItem(safetyKey) === '1';
    } catch {
      return true;
    }
  });
  const [localSeconds, setLocalSeconds] = useState(() => readNumber(timeKey));
  const [extraMinutes, setExtraMinutes] = useState(() => readNumber(extraKey));
  const [sinceBreak, setSinceBreak] = useState(0);
  const [breakLeft, setBreakLeft] = useState<number | null>(null);
  const [gate, setGate] = useState<{ text: string; answer: number } | null>(null);
  const [gateInput, setGateInput] = useState('');
  const [gateError, setGateError] = useState(false);
  const [portalTarget, setPortalTarget] = useState<Element>(() => document.body);

  useWakeLock(true);

  // In TV mode the game element is fullscreen; overlays must live inside it to stay visible.
  useEffect(() => {
    const update = () => setPortalTarget(document.fullscreenElement || document.body);
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const playedSeconds = Math.max(localSeconds, Math.floor(serverMs / 1000));
  const limitSeconds = profile.dailyLimitMin > 0 ? (profile.dailyLimitMin + extraMinutes) * 60 : 0;
  const limitReached = limitSeconds > 0 && playedSeconds >= limitSeconds;
  const breakDue = profile.breakEveryMin > 0 && sinceBreak >= profile.breakEveryMin * 60;
  const paused = !safetyOk || limitReached || breakLeft !== null;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // Freeze gestures, timers and music in the game underneath while an overlay is up.
  useEffect(() => {
    setPlayPaused(paused);
    return () => setPlayPaused(false);
  }, [paused]);
  const secondsRef = useRef(localSeconds);
  secondsRef.current = localSeconds;

  // Count active play time: only while the page is visible and no overlay is up.
  useEffect(() => {
    const timer = setInterval(() => {
      if (pausedRef.current || document.visibilityState !== 'visible') return;
      setLocalSeconds((s) => s + 1);
      setSinceBreak((s) => s + 1);
    }, 1000);
    const persist = setInterval(() => writeValue(timeKey, String(secondsRef.current)), 10000);
    return () => {
      clearInterval(timer);
      clearInterval(persist);
      writeValue(timeKey, String(secondsRef.current));
    };
  }, [timeKey]);

  // Start the rest break as soon as it is due (the daily limit takes priority).
  useEffect(() => {
    if (breakDue && breakLeft === null && !limitReached && safetyOk) {
      sfx.playPop();
      stopSpeaking();
      setBreakLeft(BREAK_SECONDS);
    }
  }, [breakDue, breakLeft, limitReached, safetyOk]);

  useEffect(() => {
    if (breakLeft === null || breakLeft <= 0) return;
    const timer = setTimeout(() => setBreakLeft((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [breakLeft]);

  useEffect(() => {
    if (limitReached) {
      sfx.stopBeat();
      stopSpeaking();
    }
  }, [limitReached]);

  // Say it once each time the child drifts too close; the banner stays until they step back.
  useEffect(() => {
    if (!tooClose || paused) return;
    sfx.playPop();
    if (useSettingsStore.getState().speakQuestions)
      speak('Con đứng gần quá. Lùi lại hai bước nhé!', 'vi-VN');
  }, [tooClose, paused]);

  const acceptSafety = () => {
    sfx.playPop();
    writeValue(safetyKey, '1');
    setSafetyOk(true);
  };

  const endBreak = () => {
    sfx.playPop();
    setBreakLeft(null);
    setSinceBreak(0);
  };

  const openGate = () => {
    setGate(makeGate());
    setGateInput('');
    setGateError(false);
  };

  const submitGate = () => {
    if (!gate) return;
    if (Number(gateInput) !== gate.answer) {
      setGateError(true);
      setGate(makeGate());
      setGateInput('');
      return;
    }
    const next = extraMinutes + EXTRA_MINUTES;
    writeValue(extraKey, String(next));
    setExtraMinutes(next);
    setGate(null);
  };

  let overlay: ReactNode = null;
  if (!safetyOk) {
    overlay = (
      <div className="guard-overlay" role="dialog" aria-modal="true" aria-label="Kiểm tra an toàn">
        <div className="guard-card">
          <div className="guard-emoji">🤸</div>
          <h2>Sẵn sàng vận động an toàn nào!</h2>
          <ul className="guard-list">
            <li>🧹 Dọn trống khoảng sàn 2 mét quanh bé, không có bàn ghế, đồ chơi.</li>
            <li>📱 Đặt điện thoại / máy tính bảng chắc chắn trên giá, ngang tầm ngực.</li>
            <li>📏 Bé đứng cách màn hình khoảng 1,5 – 2 mét để camera thấy cả hai tay.</li>
            <li>👟 Đi chân trần hoặc giày đế bám, sàn không trơn ướt.</li>
            <li>👨‍👩‍👧 Người lớn ở gần khi bé chơi.</li>
          </ul>
          <div className="guard-actions">
            <button type="button" className="btn btn-gold-3d" onClick={acceptSafety}>
              ✅ Đã sẵn sàng, chơi thôi!
            </button>
            <button type="button" className="btn btn-soft" onClick={onExit}>
              Để sau
            </button>
          </div>
        </div>
      </div>
    );
  } else if (limitReached) {
    overlay = (
      <div className="guard-overlay" role="dialog" aria-modal="true" aria-label="Hết giờ chơi hôm nay">
        <div className="guard-card">
          <div className="guard-emoji">🌙</div>
          <h2>Hôm nay {profile.name} đã chơi đủ rồi!</h2>
          <p>
            Con đã vận động và học được <strong>{Math.round(playedSeconds / 60)} phút</strong> hôm nay.
            Các siêu anh hùng cũng cần nghỉ ngơi để mai khoẻ hơn nhé!
          </p>
          {gate ? (
            <div className="guard-gate">
              <label htmlFor="guard-gate-input">
                Dành cho phụ huynh — nhập kết quả <strong>{gate.text}</strong> để cho bé chơi thêm{' '}
                {EXTRA_MINUTES} phút:
              </label>
              <div className="guard-gate-row">
                <input
                  id="guard-gate-input"
                  inputMode="numeric"
                  autoComplete="off"
                  value={gateInput}
                  onChange={(e) => setGateInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  onKeyDown={(e) => e.key === 'Enter' && submitGate()}
                />
                <button type="button" className="btn btn-primary" onClick={submitGate}>
                  Xác nhận
                </button>
              </div>
              {gateError && <small className="guard-error">Chưa đúng, thử phép tính mới nhé.</small>}
            </div>
          ) : (
            <div className="guard-actions">
              <button type="button" className="btn btn-primary" onClick={onExit}>
                👋 Tạm biệt, hẹn mai nhé
              </button>
              <button type="button" className="btn btn-soft" onClick={openGate}>
                🔑 Phụ huynh: thêm {EXTRA_MINUTES} phút
              </button>
            </div>
          )}
        </div>
      </div>
    );
  } else if (breakLeft !== null) {
    overlay = (
      <div className="guard-overlay" role="dialog" aria-modal="true" aria-label="Giờ nghỉ giải lao">
        <div className="guard-card">
          <div className="guard-emoji">💧</div>
          <h2>Giải lao một chút nào!</h2>
          <p>
            Con đã chơi liên tục {profile.breakEveryMin} phút. Uống một ngụm nước, nhìn ra xa qua cửa sổ
            và hít thở thật sâu nhé.
          </p>
          {breakLeft > 0 ? (
            <div className="guard-countdown" aria-live="polite">
              {breakLeft}
            </div>
          ) : (
            <div className="guard-actions">
              <button type="button" className="btn btn-gold-3d" onClick={endBreak}>
                💪 Con khoẻ rồi, chơi tiếp!
              </button>
              <button type="button" className="btn btn-soft" onClick={onExit}>
                Nghỉ hẳn
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {safetyOk ? children : null}
      {overlay && createPortal(overlay, portalTarget)}
      {notice &&
        !overlay &&
        createPortal(
          <div className="guard-toast" role="status">
            {notice}
          </div>,
          portalTarget
        )}
      {tooClose &&
        !overlay &&
        createPortal(
          <div className="proximity-banner" role="alert">
            <span className="proximity-emoji" aria-hidden="true">
              👣
            </span>
            <span>
              <strong>Con đứng gần màn hình quá!</strong>
              <small>Lùi lại 2 bước để bảo vệ mắt — camera sẽ nhận cử chỉ tiếp ngay.</small>
            </span>
          </div>,
          portalTarget
        )}
    </>
  );
}
