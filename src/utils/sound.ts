import type { PomodoroMode } from '../types';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Plays a gentle, pleasant bell chime using Web Audio API.
 * Defaults to 3 consecutive rings when a pomodoro or break completes.
 */
export function playChime(mode: PomodoroMode = 'work', repeats = 3): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const baseNow = ctx.currentTime;
  const notes =
    mode === 'work'
      ? [523.25, 659.25, 783.99] // C5 -> E5 -> G5 (calm completion chord)
      : mode === 'shortBreak'
      ? [587.33, 440.0]          // D5 -> A4 (gentle back-to-focus chime)
      : [493.88, 659.25, 987.77]; // B4 -> E5 -> B5 (open bell)

  const repeatSpacing = 1.15; // seconds between each ring

  for (let rep = 0; rep < repeats; rep++) {
    const startOffset = baseNow + rep * repeatSpacing;
    notes.forEach((freq, i) => {
      const t0 = startOffset + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.15, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.9);
    });
  }
}
