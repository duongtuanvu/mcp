// Pin the exact MediaPipe float16 bundles. A mirror may supply bytes, never a different model.
// SHA-256 and sizes are published by the LiteRT community model cards:
// https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite
// https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full
export const models = [
  {
    file: 'pose_landmarker_lite.task',
    bytes: 5777746,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
    object: 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    mirror: 'https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite/resolve/main/pose_landmarker_lite.task',
  },
  {
    file: 'hand_landmarker.task',
    bytes: 7819105,
    sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
    object: 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    mirror: 'https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task',
  },
];
