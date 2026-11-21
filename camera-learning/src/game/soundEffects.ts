// Web Audio API procedural sound effects for kids — zero external audio files required.
class SoundManager {
  private ctx: AudioContext | null = null;
  public muted = false;

  constructor() {
    try {
      this.muted = window.localStorage.getItem('monster-math-muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem('monster-math-muted', this.muted ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (!this.muted) {
      this.playPop();
    }
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', peakGain = 0.14, endFreq?: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      /* ignore audio errors */
    }
  }

  public playPop() {
    this.tone(520, 0, 0.07, 'sine', 0.1, 780);
  }

  public playCorrect() {
    // Cheerful major arpeggio chime
    this.tone(523.25, 0.0, 0.14, 'triangle', 0.16); // C5
    this.tone(659.25, 0.08, 0.14, 'triangle', 0.16); // E5
    this.tone(783.99, 0.16, 0.16, 'triangle', 0.18); // G5
    this.tone(1046.5, 0.24, 0.32, 'sine', 0.2, 1080); // C6
  }

  public playWrong() {
    // Silly cartoon wobble boing
    this.tone(300, 0.0, 0.16, 'sawtooth', 0.1, 220);
    this.tone(220, 0.14, 0.25, 'sawtooth', 0.1, 145);
  }

  public playAttack() {
    // Hero power whoosh + impact boom
    this.tone(240, 0.0, 0.22, 'sine', 0.16, 880);
    this.tone(680, 0.22, 0.15, 'square', 0.14, 120);
    this.tone(140, 0.25, 0.3, 'triangle', 0.22, 55);
  }

  public playChest() {
    // Magical treasure fanfare
    const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.tone(n, i * 0.07, 0.25, 'triangle', 0.16);
    });
  }
}

export const sfx = new SoundManager();
