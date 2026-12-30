import type { PomodoroMode } from '../types';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Plays a clear, resonant harmonic bell chime audible even over background music.
 * Defaults to 3 consecutive rings when a pomodoro or break completes.
 */
export function playChime(mode: PomodoroMode = 'work', repeats = 3): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const baseNow = ctx.currentTime;
  const notes =
    mode === 'work'
      ? [587.33, 739.99, 880.0]   // D5 -> F#5 -> A5 (bright, cuts clearly through music)
      : mode === 'shortBreak'
      ? [659.25, 523.25]          // E5 -> C5 (crisp return-to-focus double bell)
      : [523.25, 659.25, 1046.5]; // C5 -> E5 -> C6 (clear high chime)

  const repeatSpacing = 1.1;

  for (let rep = 0; rep < repeats; rep++) {
    const startOffset = baseNow + rep * repeatSpacing;
    notes.forEach((freq, i) => {
      const t0 = startOffset + i * 0.15;

      // Fundamental (triangle cuts through music much better than pure sine)
      const oscMain = ctx.createOscillator();
      const gainMain = ctx.createGain();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(freq, t0);

      gainMain.gain.setValueAtTime(0.0001, t0);
      gainMain.gain.exponentialRampToValueAtTime(0.42, t0 + 0.02);
      gainMain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);

      oscMain.connect(gainMain);
      gainMain.connect(ctx.destination);
      oscMain.start(t0);
      oscMain.stop(t0 + 0.9);

      // Crisp bell overtone (2x harmonic)
      const oscOver = ctx.createOscillator();
      const gainOver = ctx.createGain();
      oscOver.type = 'sine';
      oscOver.frequency.setValueAtTime(freq * 2, t0);

      gainOver.gain.setValueAtTime(0.0001, t0);
      gainOver.gain.exponentialRampToValueAtTime(0.18, t0 + 0.015);
      gainOver.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);

      oscOver.connect(gainOver);
      gainOver.connect(ctx.destination);
      oscOver.start(t0);
      oscOver.stop(t0 + 0.5);
    });
  }
}
