// Reads questions aloud with the browser's built-in voices (no audio leaves or enters the device).
// Younger children cannot read 100-character questions from TV distance; hearing them fixes that.

const LETTERS = ['A', 'B', 'C', 'D'];

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function speechSupported(): boolean {
  return synth() !== null;
}

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() || [];
  const prefix = lang.slice(0, 2).toLowerCase();
  return (
    voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
}

function utter(text: string, lang: string, rate: number) {
  const engine = synth();
  if (!engine || !text.trim()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const voice = pickVoice(lang);
  if (voice) u.voice = voice;
  u.rate = rate;
  u.pitch = 1.08;
  engine.speak(u);
}

export function stopSpeaking() {
  try {
    synth()?.cancel();
  } catch {
    /* ignore */
  }
}

/** Speak one sentence, replacing whatever is currently being read. */
export function speak(text: string, lang = 'vi-VN', rate = 0.95) {
  try {
    stopSpeaking();
    utter(text, lang, rate);
  } catch {
    /* speech is a convenience; never break the game over it */
  }
}

/** Read a question, then each option with its letter. Letters are spoken in Vietnamese-neutral form. */
export function speakQuestion(text: string, options: string[], lang = 'vi-VN') {
  try {
    stopSpeaking();
    utter(text, lang, 0.92);
    options.forEach((option, index) => {
      utter(LETTERS[index] + '. ' + option, lang, 0.95);
    });
  } catch {
    /* ignore */
  }
}

// Some browsers load voices asynchronously; touching the list early makes the first read reliable.
try {
  synth()?.getVoices();
} catch {
  /* ignore */
}
