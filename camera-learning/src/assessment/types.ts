import type { Difficulty } from '../types';
export type AssessmentTopic = { key: string; correct: number; total: number };
export type AssessmentRecord = {
  id: string;
  createdAt: number;
  grade: number;
  subject: number;
  level: Difficulty;
  bankVersion: number;
  questionSource?: 'json';
  method: 1;
  correct: number;
  total: number;
  topics: AssessmentTopic[];
};
