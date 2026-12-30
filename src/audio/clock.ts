// Pure maths for playing time, which runs at a chosen speed against the audio clock
// and stands still while paused. Every call and drift is planned in playing time
// and converted to the audio clock only when it is handed to Web Audio.

/** Speeds offered on the timeline, slowest first. */
export const SPEEDS = [0.5, 0.75, 1, 1.5, 2, 3] as const;
export const MIN_SPEED = SPEEDS[0];
export const MAX_SPEED = SPEEDS[SPEEDS.length - 1];

export const clampSpeed = (speed: number) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));

/** A moment on both clocks, and how fast playing time runs from there. */
export interface Anchor {
  audio: number;
  playing: number;
  speed: number;
}

/** Playing time at audio time `audio`. */
export const playingAt = (a: Anchor, audio: number) => a.playing + (audio - a.audio) * a.speed;

/** Audio time at playing time `playing`. */
export const audioAt = (a: Anchor, playing: number) => a.audio + (playing - a.playing) / a.speed;

/** The anchor moved to audio time `audio`, from where playing time runs at `speed`. */
export const reanchor = (a: Anchor, audio: number, speed = a.speed): Anchor => ({
  audio,
  playing: playingAt(a, audio),
  speed,
});

/** The next speed step up (1) or down (-1) from `speed`, staying at the ends. */
export function stepSpeed(speed: number, direction: 1 | -1): number {
  if (direction > 0) return SPEEDS.find((s) => s > speed + 1e-9) ?? MAX_SPEED;
  return [...SPEEDS].reverse().find((s) => s < speed - 1e-9) ?? MIN_SPEED;
}
