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
