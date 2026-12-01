import { useEffect } from 'react';
import { speakQuestion, stopSpeaking } from '../game/speech';
import { useSettingsStore } from '../settings/settingsStore';

/** Read a prompt and its options aloud whenever a new one becomes active (if the family enabled it). */
export function useSpeakPrompt(
  active: boolean,
  text: string | undefined,
  options: readonly string[] | undefined,
  lang = 'vi-VN'
) {
  const speakOn = useSettingsStore((s) => s.speakQuestions);
  useEffect(() => {
    if (!active || !text || !speakOn) return;
    speakQuestion(text, options ? [...options] : [], lang);
    return stopSpeaking;
    // Options belong to the prompt text; re-reading only when the text changes is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, text, speakOn, lang]);
}
