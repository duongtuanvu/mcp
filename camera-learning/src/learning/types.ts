import {CURRICULUM_LABELS} from '../game/curriculum-index.mjs';
export interface BuilderMission {
  id: 'foundation' | 'walls' | 'doors' | 'roof' | 'garden';
  stageTitle: string;
  topic: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
}

export interface DanceMove {
  id: string;
  poseKey: string;
  english: string;
  vietnamese: string;
  bodyPart: string;
  emoji: string;
  direction: string;
  beatNumber?: number;
}

export interface DanceRoutine {
  tempoBpm: number;
  /** Seconds the child has to strike each pose before the song moves on. */
  moveSeconds: number;
  steps: DanceMove[];
}

export interface DrivingMission {
  id: string;
  stopName: string;
  stopEmoji: string;
  targetPos: { x: number; z: number };
  directionHint: string;
  topic: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
}

export interface TopicStat {
  correct: number;
  total: number;
}

export type LearningStatsMap = Record<string, TopicStat>;

/** Vietnamese labels for the topic/category keys stored in learningStats. */
export const TOPIC_LABELS: Record<string, string> = {
  ...CURRICULUM_LABELS,
  'word-problem': 'Toán có lời văn',
  reasoning: 'Quy luật & suy luận',
  geometry: 'Hình học',
  arithmetic: 'Tính toán',
  measurement: 'Đo lường',
  logic: 'Tư duy logic',
  road_safety: 'An toàn giao thông',
  vocabulary: 'Từ vựng tiếng Anh',
  grammar: 'Ngữ pháp',
  'contextual-vocabulary': 'Từ vựng theo ngữ cảnh',
  'subject-verb-agreement': 'Chia động từ',
  'reading-inference': 'Đọc hiểu tiếng Anh',
  'event-order': 'Thứ tự sự việc',
  questions: 'Câu hỏi tiếng Anh',
  'reading-reasoning': 'Đọc & so sánh',
  'timeline-inference': 'Trình tự thời gian',
  'grammar-in-context': 'Ngữ pháp trong câu',
  'multi-sentence-reading': 'Đọc nhiều câu',
  'cause-effect-reading': 'Nguyên nhân – kết quả (Anh)',
  english_actions: 'Tiếng Anh vận động',
  punctuation: 'Dấu câu',
  'nguyên-nhân-kết-quả': 'Nguyên nhân – kết quả',
  'trình-tự': 'Trình tự',
  'đồng-nghĩa': 'Từ đồng nghĩa',
  'đọc-hiểu-so-sánh': 'Đọc hiểu so sánh',
  'điều-kiện-kết-quả': 'Điều kiện – kết quả',
  'quan-hệ-tương-phản': 'Quan hệ tương phản',
  'sắp-xếp-sự-việc': 'Sắp xếp sự việc',
  'đọc-hiểu-thông-tin': 'Đọc hiểu thông tin',
  'suy-luận-phẩm-chất': 'Suy luận',
  'dấu-câu-trong-hội-thoại': 'Dấu câu hội thoại',
};
