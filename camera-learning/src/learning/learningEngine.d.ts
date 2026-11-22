import type { Difficulty } from '../types';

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
  poseKey: 'ANSWER_A' | 'ANSWER_B' | 'ANSWER_C' | 'ANSWER_D' | 'PUNCH';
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

export const DANCE_MOVES: readonly DanceMove[];
export function generateBuilderMissions(grade?: number, difficulty?: Difficulty): BuilderMission[];
export function generateDanceRoutine(grade?: number, difficulty?: Difficulty): DanceRoutine;
export function generateDanceQuiz(grade?: number): {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
};
export function generateDrivingMissions(grade?: number, difficulty?: Difficulty): DrivingMission[];
export function recordLearningAttempt(
  stats: LearningStatsMap,
  topic: string,
  isCorrect: boolean
): LearningStatsMap;
export function getWeakestTopic(
  stats: LearningStatsMap
): { topic: string; accuracy: number; total: number } | null;
