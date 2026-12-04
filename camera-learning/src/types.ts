export type Difficulty = 'medium' | 'hard' | 'very-hard';
export type Gender = 'boy' | 'girl';
export type AdventureMode = 'football' | 'market' | 'cooking' | 'farm' | 'detective' | 'space';
export type GameMode = 'arena' | 'builder' | 'dance' | 'driving' | AdventureMode;

export interface ParentUser {
  id: string;
  email: string;
}

export interface Profile {
  id: string;
  name: string;
  grade: number;
  difficulty: Difficulty;
  subject: number;
  gender: Gender;
  /** Index into HERO_AVATARS, or -1 when the parent has not picked one yet. */
  avatar: number;
  /** Minutes per day the child may play; 0 = no limit. */
  dailyLimitMin: number;
  /** Remind the child to rest after this many minutes of continuous play; 0 = off. */
  breakEveryMin: number;
  /** The game adapts the question level to the child, starting from `difficulty`. */
  autoLevel: boolean;
  created_at?: number;
}

export type ProfileFields = Omit<Profile, 'id' | 'created_at'>;

export type SpeechSegment = {lang:'vi-VN'|'en-US';text:string};
export interface QuestionSpeech {
  segments: SpeechSegment[];
  readOptions: boolean;
  mode?: string;
  fallbackText?: string;
  optionLabels?: Record<string,string>;
  optionSegments?: Record<string,SpeechSegment[]>;
}
export interface Question {
  id?: number;
  subject: number;
  text: string;
  /** Short scene label ("Thứ Hai · Thư viện") shown as a chip, never read aloud. */
  context?: string;
  options: string[];
  correct: number;
  explanation: string;
  category?: string;
  topic?: string;
  topicName?: string;
  semester?: number;
  visual?: unknown;
  speech?: QuestionSpeech;
  sourceBankKey?: string;
}

export interface QuestionBank {
  grade: number;
  level: Difficulty;
  subject: number;
  version: number;
  questions: Question[];
}

export interface SessionStats {
  mode: GameMode;
  /** Subject actually practised (Builder/Driving = maths, Dance = English). */
  subject: number;
  /** Level actually played (differs from the profile's base level when auto-level is on). */
  difficulty?: Difficulty;
  correct: number;
  asked: number;
  mistakes: number;
  coins: number;
  /** Camera movements performed (punches, raised arms, dance poses, body answers). */
  moves: number;
  durationMs: number;
}

export interface ProgressDay {
  day: number;
  sessions: number;
  correct: number;
  asked: number;
  durationMs: number;
  moves: number;
}

export interface Progress {
  summary: {
    sessions: number;
    correct: number;
    asked: number;
    mistakes: number;
    coins: number;
    durationMs: number;
    moves: number;
  };
  /** Local-day index (days since epoch in the client's time zone) of "today". */
  today: number;
  byDay: ProgressDay[];
  bySubject: Array<{ subject: number; sessions: number; correct: number; asked: number }>;
  byMode: Array<{
    mode: GameMode;
    sessions: number;
    correct: number;
    asked: number;
    durationMs: number;
    moves: number;
  }>;
  history: Array<{
    play_id: string;
    mode: GameMode;
    grade: number;
    difficulty: Difficulty;
    subject: number;
    correct: number;
    asked: number;
    mistakes: number;
    coins: number;
    moves: number;
    duration_ms: number;
    created_at: number;
  }>;
}
