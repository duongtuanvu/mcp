import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';
import { createGestureEngine } from './gesture-engine.mjs';
import { createHandGestureEngine } from './hand-gesture.mjs';
import { cameraRequest, flipCamera } from './camera-facing.mjs';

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

export interface CameraGesturesOptions {
  resetKey?: string | number;
  rememberPreference?: boolean;
}

const WASM = '/vision/wasm';
const POSE_MODEL = '/vision/pose_landmarker_lite.task';
const HAND_MODEL = '/vision/hand_landmarker.task';
const PREF_KEY = 'monster-world-camera-pref';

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

  const [status, setStatus] = useState<CameraStatus>('off');
  const [message, setMessage] = useState('Nhấn Bật Camera AI để giơ 1–4 ngón tay trả lời!');
  const [cameraActive, setCameraActive] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [fps, setFps] = useState(0);
  const [handCount, setHandCount] = useState<number | null>(null);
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
  const phaseRef = useRef(phase);
  const gestureRef = useRef<ReturnType<typeof createGestureEngine> | null>(null);
  const handGestureRef = useRef<ReturnType<typeof createHandGestureEngine> | null>(null);

  useEffect(() => {
    callbackRef.current = onGesture;
  }, [onGesture]);

  // Reset gesture engines on phase change
  useEffect(() => {
    phaseRef.current = phase;
    gestureRef.current?.reset();
    handGestureRef.current?.reset(false);
    setHandCount(null);
    setHoldProgress(0);
    setDetectedPose(null);
    setWaitingRelease(false);
  }, [phase]);

  // Reset hand/pose confirmation cleanly when moving to a new question (prevents accidental double-answer!)
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current === resetKey) return;
    prevResetKey.current = resetKey;
    gestureRef.current?.reset();
    handGestureRef.current?.reset(true);
    setHoldProgress(0);
    setDetectedPose(null);
  }, [resetKey]);

  const start = useCallback(() => {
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
    setTracking(false);
    setHandCount(null);
    setHoldProgress(0);
    setDetectedPose(null);
    setFps(0);
    setStatus(enabled ? 'requesting' : 'off');
    setMessage(
      enabled
        ? 'Đang chuyển camera trước/sau…'
        : 'Đã chọn ' +
            (next === 'user' ? 'camera trước' : 'camera sau') +
            '. Nhấn Bật Camera AI để bắt đầu.'
    );
  }, [enabled, facingMode]);

  const stop = useCallback(() => {
    if (rememberPref) writeCameraPref(false);
    setEnabled(false);
    setCameraActive(false);
    setTracking(false);
    setHandCount(null);
    setHoldProgress(0);
    setDetectedPose(null);
    setWaitingRelease(false);
    setFps(0);
    setStatus('off');
    setMessage('Camera đã tắt. Bạn vẫn có thể chạm đáp án hoặc bật lại Camera AI bất cứ lúc nào.');
  }, [rememberPref]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false,
      frame = 0;
    let lastVideoTime = -1,
      lastTick = 0,
      intervalCount = 0,
      intervalStart = performance.now(),
      lastInfoTime = 0;
    let pose: PoseLandmarker | undefined,
      hand: HandLandmarker | undefined,
      stream: MediaStream | undefined;
    let video: HTMLVideoElement | undefined;
    let frameErrors = 0;

    const emit = ({ type }: { type: GestureType }) => {
      if (disposed) return;
      setLastGesture(type);
      callbackRef.current(type);
    };

    const poseEngine = createGestureEngine(emit);
    const handEngine = createHandGestureEngine(emit, { holdMs: 550 });
    gestureRef.current = poseEngine;
    handGestureRef.current = handEngine;

    async function setup() {
      try {
        if (!window.isSecureContext) throw Error('Camera cần truy cập qua HTTPS.');
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error('Trình duyệt không hỗ trợ camera.');
        setStatus('requesting');
        setMessage('Đang xin quyền camera…');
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

        if (rememberPref) writeCameraPref(true);
        setCameraActive(true);
        setStatus('loading');
        setMessage(
          (facingMode === 'user' ? 'Camera trước' : 'Camera sau') +
            ' đã mở. Đang tải AI nhận diện…'
        );

        const resolver = await FilesetResolver.forVisionTasks(WASM);
        if (disposed) return;

        hand = await HandLandmarker.createFromOptions(resolver, {
          baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        });
        if (disposed) {
          hand.close();
          return;
        }
        setMessage('Đã tải nhận diện tay. Đang khởi động nhận diện cơ thể…');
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
        if (disposed) {
          pose.close();
          return;
        }
        setStatus('ready');
        setMessage(
          'AI sẵn sàng (' +
            (facingMode === 'user' ? 'camera trước' : 'camera sau') +
            '): giơ 1–4 ngón, giữ 0,55 giây.'
        );

        const loop = (time: number) => {
          if (disposed || !hand || !pose || !video) return;
          frame = requestAnimationFrame(loop);
          if (time - lastTick < 67) return; // ~15 inference FPS
          lastTick = time;
          if (video.readyState < 2 || video.videoWidth === 0 || video.currentTime === lastVideoTime)
            return;
          lastVideoTime = video.currentTime;
          try {
            const currentPhase = phaseRef.current;
            if (currentPhase === 'question') {
              const result = hand.detectForVideo(video, time);
              const info = handEngine.update(result.landmarks?.[0] || [], currentPhase);
              if (time - lastInfoTime > 90) {
                setTracking(info.tracking);
                setHandCount(info.tracking ? info.count : null);
                setHoldProgress(info.holdProgress || 0);
                setWaitingRelease('waitingRelease' in info && Boolean(info.waitingRelease));
                setDetectedPose(null);
                lastInfoTime = time;
              }
            } else if (
              currentPhase === 'attack' ||
              currentPhase === 'reward' ||
              currentPhase === 'dance'
            ) {
              const result = pose.detectForVideo(video, time);
              const info = poseEngine.update(result.landmarks?.[0] || [], currentPhase);
              if (time - lastInfoTime > 90) {
                setTracking(info.tracking);
                setHandCount(null);
                setHoldProgress(info.holdProgress || 0);
                setDetectedPose(info.danceAction || null);
                setWaitingRelease(false);
                lastInfoTime = time;
              }
            } else {
              handEngine.update([], 'idle');
              poseEngine.update([], 'idle');
              if (time - lastInfoTime > 180) {
                setTracking(false);
                setHandCount(null);
                setHoldProgress(0);
                setDetectedPose(null);
                setWaitingRelease(false);
                lastInfoTime = time;
              }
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
      } catch (error) {
        if (disposed) return;
        if (rememberPref) writeCameraPref(false);
        setStatus('error');
        const missing =
          error instanceof DOMException &&
          ['NotFoundError', 'OverconstrainedError'].includes(error.name);
        const reason = missing
          ? 'Không tìm thấy ' +
            (facingMode === 'user' ? 'camera trước' : 'camera sau') +
            ' trên thiết bị.'
          : error instanceof Error
            ? error.message
            : 'Không khởi động được camera hoặc AI.';
        setMessage('Không thể nhận diện: ' + reason + ' Nhấn Thử lại camera hoặc dùng nút chạm.');
        stream?.getTracks().forEach((t) => t.stop());
        if (video && video.srcObject === stream) video.srcObject = null;
        setCameraActive(false);
        setTracking(false);
        setHandCount(null);
        setHoldProgress(0);
        setDetectedPose(null);
      }
    }

    void setup();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      try {
        pose?.close();
      } catch {
        /* ignore */
      }
      try {
        hand?.close();
      } catch {
        /* ignore */
      }
      stream?.getTracks().forEach((t) => t.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
    };
  }, [enabled, attempt, facingMode, rememberPref]);

  return {
    videoRef,
    status,
    message,
    cameraActive,
    tracking,
    fps,
    handCount,
    holdProgress,
    detectedPose,
    waitingRelease,
    lastGesture,
    start,
    stop,
    facingMode,
    switchCamera,
  };
}

export type CameraGesturesHandle = ReturnType<typeof useCameraGestures>;
