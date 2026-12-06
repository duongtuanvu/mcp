import { create } from 'zustand';

/** How the child picks A/B/C/D: counting fingers (close to the phone) or whole-body poses (TV distance). */
export type AnswerMode = 'fingers' | 'body';

interface DeviceSettings {
  answerMode: AnswerMode;
  /** Read each new question aloud. */
  speakQuestions: boolean;
  /** Background beat in Dance Studio. */
  music: boolean;
}

interface SettingsState extends DeviceSettings {
  setAnswerMode: (mode: AnswerMode) => void;
  toggleAnswerMode: () => void;
  toggleSpeak: () => boolean;
  toggleMusic: () => boolean;
}

const KEY = 'monster-math-settings-v1';
const DEFAULTS: DeviceSettings = { answerMode: 'fingers', speakQuestions: true, music: true };

function load(): DeviceSettings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<DeviceSettings>;
    return {
      answerMode: parsed.answerMode === 'body' ? 'body' : 'fingers',
      speakQuestions: parsed.speakQuestions !== false,
      music: parsed.music !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

function save(state: DeviceSettings) {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        answerMode: state.answerMode,
        speakQuestions: state.speakQuestions,
        music: state.music,
      })
    );
  } catch {
    /* private mode / quota: settings just do not persist */
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...load(),
  setAnswerMode: (answerMode) => {
    set({ answerMode });
    save(get());
  },
  toggleAnswerMode: () => {
    set({ answerMode: get().answerMode === 'fingers' ? 'body' : 'fingers' });
    save(get());
  },
  toggleSpeak: () => {
    set({ speakQuestions: !get().speakQuestions });
    save(get());
    return get().speakQuestions;
  },
  toggleMusic: () => {
    set({ music: !get().music });
    save(get());
    return get().music;
  },
}));
