import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';
import { createGestureEngine } from './gesture-engine.mjs';
import { createHandGestureEngine } from './hand-gesture.mjs';
import { cameraRequest, flipCamera } from './camera-facing.mjs';
import { useSettingsStore, type AnswerMode } from '../settings/settingsStore';
import { isPlayPaused, isTooClose, setTooClose } from '../settings/playPause';
import { createProximityMonitor } from './proximity.mjs';

export type GestureType =
  | 'ANSWER_A'
  | 'ANSWER_B'
  | 'ANSWER_C'
  | 'ANSWER_D'
  | 'PUNCH'
  | 'OPEN_CHEST'
  | 'LEFT_ARM_UP'
  | 'RIGHT_ARM_UP'
  | 'HANDS_UP'
  | 'CLAP'
  | 'LEAN_LEFT'
  | 'LEAN_RIGHT';

export type CameraStatus = 'off' | 'requesting' | 'loading' | 'ready' | 'error';

/** Continuous body-steering signal, emitted every inference frame during the 'drive' phase. */
export interface DriveFrame {
  tracking: boolean;
  /** -1 (right) … +1 (left) */
  steer: number;
  /** 0 … 1 */
  throttle: number;
}

export interface CameraGesturesOptions {
  resetKey?: string | number;
  rememberPreference?: boolean;
  onDriveFrame?: (frame: DriveFrame) => void;
}

const WASM = '/vision/wasm';
const POSE_MODEL = '/vision/pose_landmarker_lite.task';
const HAND_MODEL = '/vision/hand_landmarker.task';
const PREF_KEY = 'monster-world-camera-pref';
const ANSWER_INDEX: Record<string, number> = { ANSWER_A: 0, ANSWER_B: 1, ANSWER_C: 2, ANSWER_D: 3 };
const HAND_HOLD_MS = 550;
/** Whole-body poses are held a little longer: children wave their arms around between answers. */
const BODY_HOLD_MS = 700;

interface VisionModels {
  hand: HandLandmarker;
  pose: PoseLandmarker;
}

/**
 * The two MediaPipe models are loaded once per page and shared by every game screen. Only the
 * camera stream is opened/closed per screen, so moving between modes no longer re-initialises AI.
 */
let modelsPromise: Promise<VisionModels> | null = null;

function loadModels(onStage: (message: string) => void): Promise<VisionModels> {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      const resolver = await FilesetResolver.forVisionTasks(WASM);
      const hand = await HandLandmarker.createFromOptions(resolver, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
      onStage('Đã tải nhận diện tay. Đang khởi động nhận diện cơ thể…');
      let pose: PoseLandmarker;
      try {
        pose = await PoseLandmarker.createFromOptions(resolver, {
          baseOptions: { modelAssetPath: POSE_MODEL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        pose = await PoseLandmarker.createFromOptions(resolver, {
          baseOptions: { modelAssetPath: POSE_MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
      }
      return { hand, pose };
    })();
    // A failed load must not be cached, or "Thử lại" could never succeed.
    modelsPromise.catch(() => {
      modelsPromise = null;
    });
  }
  return modelsPromise;
}

function dropModels() {
  const pending = modelsPromise;
  modelsPromise = null;
  pending
    ?.then(({ hand, pose }) => {
      try {
        hand.close();
      } catch {
        /* ignore */
      }
      try {
        pose.close();
      } catch {
        /* ignore */
      }
    })
    .catch(() => {});
}

function readCameraPref(): boolean {
  try {
    return window.localStorage.getItem(PREF_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeCameraPref(on: boolean) {
  try {
    window.localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
}

export function useCameraGestures(
  onGesture: (type: GestureType) => void,
  phase: string,
  options?: CameraGesturesOptions
) {
  const rememberPref = options?.rememberPreference !== false;
  const resetKey = options?.resetKey ?? 0;
  const answerMode = useSettingsStore((s) => s.answerMode);
  const toggleAnswerMode = useSettingsStore((s) => s.toggleAnswerMode);

  const [status, setStatus] = useState<CameraStatus>('off');
  const [message, setMessage] = useState('Nhấn Bật Camera AI để trả lời bằng cử chỉ!');
  const [cameraActive, setCameraActive] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [fps, setFps] = useState(0);
  const [handCount, setHandCount] = useState<number | null>(null);
  const [aimIndex, setAimIndex] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [detectedPose, setDetectedPose] = useState<string | null>(null);
  const [waitingRelease, setWaitingRelease] = useState(false);
  const [lastGesture, setLastGesture] = useState('');
  const [enabled, setEnabled] = useState<boolean>(() => (rememberPref ? readCameraPref() : false));
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>(() => {
    try {
      return window.localStorage.getItem('monster-math-camera') === 'environment'
        ? 'environment'
        : 'user';
    } catch {
      return 'user';
    }
  });
  const [attempt, setAttempt] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const callbackRef = useRef(onGesture);
  const driveRef = useRef(options?.onDriveFrame);
  const phaseRef = useRef(phase);
  const modeRef = useRef<AnswerMode>(answerMode);
  const gestureRef = useRef<ReturnType<typeof createGestureEngine> | null>(null);
  const handGestureRef = useRef<ReturnType<typeof createHandGestureEngine> | null>(null);
  const autoRestartsRef = useRef<number[]>([]);

  useEffect(() => {
    callbackRef.current = onGesture;
    driveRef.current = options?.onDriveFrame;
  });

  const clearReadout = useCallback(() => {
    setTracking(false);
    setHandCount(null);
    setAimIndex(null);
    setHoldProgress(0);
    setDetectedPose(null);
    setWaitingRelease(false);
  }, []);

  // Reset gesture engines when the phase or the answer style changes.
  useEffect(() => {
    phaseRef.current = phase;
    modeRef.current = answerMode;
    gestureRef.current?.reset();
    handGestureRef.current?.reset(false);
    clearReadout();
  }, [phase, answerMode, clearReadout]);

  // A new question: whatever the child is still holding must be released before it can count.
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current === resetKey) return;
    prevResetKey.current = resetKey;
    gestureRef.current?.reset(true);
    handGestureRef.current?.reset(true);
    setHoldProgress(0);
    setAimIndex(null);
    setDetectedPose(null);
  }, [resetKey]);

  const start = useCallback(() => {
    autoRestartsRef.current = [];
    setMessage('Đang xin quyền camera…');
    setStatus('requesting');
    setLastGesture('');
    setAttempt((n) => n + 1);
    setEnabled(true);
  }, []);

  const switchCamera = useCallback(() => {
    const next = flipCamera(facingMode) as 'user' | 'environment';
    try {
      window.localStorage.setItem('monster-math-camera', next);
    } catch {
      /* ignore */
    }
    setFacingMode(next);
    setCameraActive(false);
    clearReadout();
    setFps(0);
    setStatus(enabled ? 'requesting' : 'off');
    setMessage(
      enabled
        ? 'Đang chuyển camera trước/sau…'
        : 'Đã chọn ' +
            (next === 'user' ? 'camera trước' : 'camera sau') +
            '. Nhấn Bật Camera AI để bắt đầu.'
    );
  }, [enabled, facingMode, clearReadout]);

  const stop = useCallback(() => {
    if (rememberPref) writeCameraPref(false);
    setEnabled(false);
    setCameraActive(false);
    clearReadout();
    setFps(0);
    setStatus('off');
    setMessage('Camera đã tắt. Bạn vẫn có thể chạm đáp án hoặc bật lại Camera AI bất cứ lúc nào.');
  }, [rememberPref, clearReadout]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false,
      frame = 0,
      watchdog: ReturnType<typeof setInterval> | undefined;
    let lastVideoTime = -1,
      lastTick = 0,
      intervalCount = 0,
      intervalStart = performance.now(),
      lastInfoTime = 0,
      lastFrameAt = performance.now(),
      running = false;
    let stream: MediaStream | undefined;
    let video: HTMLVideoElement | undefined;
    let track: MediaStreamTrack | undefined;
    let frameErrors = 0;

    const emit = ({ type }: { type: GestureType }) => {
      // A rest-break / time-limit overlay is covering the game: gestures must not reach it.
      // ...or the child is standing too close: stepping back is the only way to continue hands-free.
      if (disposed || isPlayPaused() || isTooClose()) return;
      setLastGesture(type);
      callbackRef.current(type);
    };

    const poseEngine = createGestureEngine(emit, { holdMs: BODY_HOLD_MS });
    const handEngine = createHandGestureEngine(emit, { holdMs: HAND_HOLD_MS });
    const proximity = createProximityMonitor();
    /** Portrait frames are narrower, so the same child fills more of the width: compensate. */
    const frameScale = () =>
      video && video.videoWidth < video.videoHeight ? video.videoWidth / video.videoHeight : 1;
    gestureRef.current = poseEngine;
    handGestureRef.current = handEngine;

    /**
     * The camera can die without any exception: an incoming call, the tab going to the background,
     * iOS reclaiming the capture session. Reopen it — but give up after a few tries in a minute
     * and show the manual "Thử lại" button instead of looping forever.
     */
    const autoRestart = (reason: string) => {
      if (disposed) return;
      const t = performance.now();
      autoRestartsRef.current = autoRestartsRef.current.filter((x) => t - x < 60000);
      if (autoRestartsRef.current.length >= 3) {
        setStatus('error');
        setCameraActive(false);
        clearReadout();
        setMessage('Camera bị ngắt nhiều lần (' + reason + '). Nhấn Thử lại Camera để mở lại.');
        return;
      }
      autoRestartsRef.current.push(t);
      setStatus('requesting');
      setMessage('Camera bị gián đoạn (' + reason + '), đang mở lại…');
      setAttempt((n) => n + 1);
    };

    const onTrackEnded = () => autoRestart('thiết bị dừng camera');
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || disposed) return;
      lastFrameAt = performance.now();
      if (track && track.readyState === 'ended') autoRestart('ứng dụng vừa quay lại');
      else video?.play().catch(() => {});
    };

    async function setup() {
      try {
        if (!window.isSecureContext) throw Error('Camera cần truy cập qua HTTPS.');
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error('Trình duyệt không hỗ trợ camera.');
        setStatus('requesting');
        try {
          stream = await navigator.mediaDevices.getUserMedia(cameraRequest(facingMode));
        } catch (error) {
          const unsupported =
            error instanceof DOMException &&
            ['OverconstrainedError', 'NotFoundError'].includes(error.name);
          if (facingMode !== 'user' || !unsupported) throw error;
          stream = await navigator.mediaDevices.getUserMedia(cameraRequest('user', true));
        }
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video = videoRef.current ?? undefined;
        if (!video) throw Error('Không tìm thấy khung camera.');
        video.srcObject = stream;
        await video.play();
        if (disposed) return;
        track = stream.getVideoTracks()[0];
        track?.addEventListener('ended', onTrackEnded);
        document.addEventListener('visibilitychange', onVisibility);

        if (rememberPref) writeCameraPref(true);
        setCameraActive(true);
        setStatus('loading');
        setMessage(
          (facingMode === 'user' ? 'Camera trước' : 'Camera sau') + ' đã mở. Đang tải AI nhận diện…'
        );

        const { hand, pose } = await loadModels((stage) => {
          if (!disposed) setMessage(stage);
        });
        if (disposed) return;
        setStatus('ready');
        setMessage(
          'AI sẵn sàng (' + (facingMode === 'user' ? 'camera trước' : 'camera sau') + ').'
        );
        running = true;
        lastFrameAt = performance.now();

        const publish = (
          time: number,
          next: {
            tracking: boolean;
            handCount: number | null;
            aim: number | null;
            hold: number;
            pose: string | null;
            waiting: boolean;
          }
        ) => {
          if (time - lastInfoTime <= 90) return;
          lastInfoTime = time;
          setTracking(next.tracking);
          setHandCount(next.handCount);
          setAimIndex(next.aim);
          setHoldProgress(next.hold);
          setDetectedPose(next.pose);
          setWaitingRelease(next.waiting);
        };

        const loop = (time: number) => {
          if (disposed || !video) return;
          frame = requestAnimationFrame(loop);
          if (time - lastTick < 67) return; // ~15 inference FPS
          lastTick = time;
          if (video.readyState < 2 || video.videoWidth === 0 || video.currentTime === lastVideoTime)
            return;
          lastVideoTime = video.currentTime;
          lastFrameAt = time;
          try {
            const currentPhase = phaseRef.current;
            const bodyAnswers = modeRef.current === 'body';
            if (currentPhase === 'question' && !bodyAnswers) {
              const result = hand.detectForVideo(video, time);
              const info = handEngine.update(result.landmarks?.[0] || [], currentPhase);
              setTooClose(proximity.update('hand', info.tracking ? info.size : 0, time));
              publish(time, {
                tracking: info.tracking,
                handCount: info.tracking ? info.count : null,
                aim:
                  info.tracking && !info.waitingRelease && info.count >= 1 && info.count <= 4
                    ? info.count - 1
                    : null,
                hold: info.holdProgress || 0,
                pose: null,
                waiting: Boolean(info.waitingRelease),
              });
            } else if (
              currentPhase === 'question' ||
              currentPhase === 'attack' ||
              currentPhase === 'reward' ||
              currentPhase === 'dance' ||
              currentPhase === 'drive'
            ) {
              const result = pose.detectForVideo(video, time);
              const info = poseEngine.update(result.landmarks?.[0] || [], currentPhase);
              setTooClose(proximity.update('body', info.tracking ? info.size * frameScale() : 0, time));
              if (currentPhase === 'drive') {
                const live = info.tracking && !isPlayPaused() && !isTooClose();
                driveRef.current?.({
                  tracking: live,
                  steer: live ? info.steer : 0,
                  throttle: live ? info.throttle : 0,
                });
              }
              const answering = currentPhase === 'question';
              publish(time, {
                tracking: info.tracking,
                handCount: null,
                aim:
                  answering && info.answer && !info.waitingRelease
                    ? ANSWER_INDEX[info.answer]
                    : null,
                hold: info.holdProgress || 0,
                pose: currentPhase === 'dance' ? info.danceAction || null : null,
                waiting: answering && Boolean(info.waitingRelease),
              });
            } else {
              handEngine.update([], 'idle');
              poseEngine.update([], 'idle');
              setTooClose(proximity.update('body', 0, time));
              publish(time, {
                tracking: false,
                handCount: null,
                aim: null,
                hold: 0,
                pose: null,
                waiting: false,
              });
            }
            frameErrors = 0;
            intervalCount++;
            if (time - intervalStart > 1000) {
              setFps(Math.round((intervalCount * 1000) / (time - intervalStart)));
              intervalStart = time;
              intervalCount = 0;
            }
          } catch (error) {
            frameErrors++;
            if (frameErrors === 5) {
              running = false;
              // The model instance may be broken (lost WebGL context); rebuild it on the next try.
              dropModels();
              setStatus('error');
              setMessage(
                'AI không xử lý được khung hình: ' +
                  (error instanceof Error ? error.message : 'Lỗi nhận diện') +
                  '. Nhấn Thử lại camera.'
              );
              cancelAnimationFrame(frame);
            }
          }
        };
        frame = requestAnimationFrame(loop);

        // Frames stopped arriving while the page is visible → the capture session is dead.
        watchdog = setInterval(() => {
          if (!running || disposed || document.visibilityState !== 'visible') return;
          if (performance.now() - lastFrameAt > 5000) {
            running = false;
            autoRestart('không nhận được hình');
          }
        }, 2000);
      } catch (error) {
        if (disposed) return;
        if (rememberPref) writeCameraPref(false);
        setStatus('error');
        const missing =
          error instanceof DOMException &&
          ['NotFoundError', 'OverconstrainedError'].includes(error.name);
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        const reason = missing
          ? 'Không tìm thấy ' +
            (facingMode === 'user' ? 'camera trước' : 'camera sau') +
            ' trên thiết bị.'
          : denied
            ? 'Chưa được cấp quyền camera. Hãy cho phép camera trong cài đặt trình duyệt.'
            : error instanceof Error
              ? error.message
              : 'Không khởi động được camera hoặc AI.';
        setMessage('Không thể nhận diện: ' + reason + ' Nhấn Thử lại camera hoặc dùng nút chạm.');
        stream?.getTracks().forEach((t) => t.stop());
        if (video && video.srcObject === stream) video.srcObject = null;
        setCameraActive(false);
        clearReadout();
      }
    }

    void setup();
    return () => {
      disposed = true;
      setTooClose(false);
      cancelAnimationFrame(frame);
      if (watchdog) clearInterval(watchdog);
      document.removeEventListener('visibilitychange', onVisibility);
      track?.removeEventListener('ended', onTrackEnded);
      // Models stay cached for the next screen; only the camera itself is released.
      stream?.getTracks().forEach((t) => t.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
    };
  }, [enabled, attempt, facingMode, rememberPref, clearReadout]);

  return {
    videoRef,
    status,
    message,
    cameraActive,
    tracking,
    fps,
    handCount,
    /** Answer (0–3) the child is currently aiming at, by fingers or by body pose. */
    aimIndex,
    holdProgress,
    detectedPose,
    waitingRelease,
    lastGesture,
    answerMode,
    toggleAnswerMode,
    start,
    stop,
    facingMode,
    switchCamera,
  };
}

export type CameraGesturesHandle = ReturnType<typeof useCameraGestures>;
