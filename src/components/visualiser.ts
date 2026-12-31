// Pure helpers for the visualiser.

/** Quietest level shown, in dB below full scale. */
export const FLOOR_DB = -54;

/** RMS (0–1) to a 0–1 display height on a dB scale, so quiet sounds still show. */
export function displayLevel(rms: number): number {
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

/** Rises quickly and falls slowly, so short calls read as bumps rather than flicker. */
export function smooth(previous: number, target: number, attack = 0.6, release = 0.12): number {
  const k = target > previous ? attack : release;
  return previous + (target - previous) * k;
}

/**
 * Shades of a category colour, one per channel: mixed towards black (below 0) or
 * white (above 0). Ordered so channels stacked next to each other differ clearly;
 * checked against both chart backgrounds and the other categories.
 */
export const SHADES = [0, -0.35, 0.3, -0.18];

/** A CSS hex colour with all six digits: the build shortens `#ffffff` to `#fff`. */
export const fullHex = (hex: string) => (/^#[0-9a-f]{3}$/i.test(hex) ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex);

/** A hex colour, short or full, let through by `alpha` (0 to 1). */
export const withAlpha = (hex: string, alpha: number) =>
  fullHex(hex) + Math.round(255 * alpha).toString(16).padStart(2, '0');

/** A shade of a hex colour. */
export function shade(hex: string, slot: number): string {
  const m = SHADES[slot % SHADES.length];
  const full = fullHex(hex);
  const channels = [1, 3, 5].map((i) => {
    const x = parseInt(full.slice(i, i + 2), 16);
    return Math.round(m > 0 ? x + (255 - x) * m : x * (1 + m));
  });
  return `#${channels.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Lowest slot not in use, so a channel keeps its shade while others come and go. */
export function freeSlot(used: readonly number[]): number {
  let slot = 0;
  while (used.includes(slot)) slot++;
  return slot;
}

/** Index of the band containing `value` in a stack of heights (bottom to top), or -1. */
export function bandAt(heights: readonly number[], value: number): number {
  let top = 0;
  for (let i = 0; i < heights.length; i++) {
    top += heights[i];
    if (heights[i] > 0 && value <= top) return i;
  }
  return -1;
}

/**
 * The chart's paper, seen from the front: flat in the middle and bending away over a roller
 * at each side, a quarter turn, so what is on the rollers looks squeezed.
 */
export interface Paper {
  /** Left and right edge of what can be seen of it, in pixels. */
  left: number;
  right: number;
  /** Radius of the rollers. */
  radius: number;
}

/** Length of the paper from edge to edge, measured along its surface. */
const paperLength = ({ left, right, radius }: Paper) => right - left - 2 * radius + Math.PI * radius;

/** Where a point of the paper (0-1 along its surface) is seen. */
export function paperX(paper: Paper, along: number): number {
  const { left, right, radius } = paper;
  const length = paperLength(paper);
  const bend = (Math.PI / 2) * radius;
  const s = along * length;
  if (s < bend) return left + radius * (1 - Math.cos(s / radius));
  if (s > length - bend) return right - radius * (1 - Math.cos((length - s) / radius));
  return left + radius + s - bend;
}

/** The point of the paper (0-1 along its surface) seen at `x`; beyond its edges, the nearest one. */
export function paperAt(paper: Paper, x: number): number {
  const { left, right, radius } = paper;
  const length = paperLength(paper);
  const from = Math.max(0, x - left);
  const to = Math.max(0, right - x);
  if (from < radius) return (radius * Math.acos(1 - from / radius)) / length;
  if (to < radius) return 1 - (radius * Math.acos(1 - to / radius)) / length;
  return (from - radius + (Math.PI / 2) * radius) / length;
}

/** Range of the level meters. It goes above 0 dB to show how far over the mix would be without the peak guard. */
export const METER_MIN_DB = -48;
export const METER_MAX_DB = 6;
/** Where the master meter turns amber and red. Red is where the peak guard starts rounding off (0.8, see curves.ts). */
export const METER_ZONES = { amber: -12, red: -2 };
/** How long the peak line sticks, then how fast it and the bar fall (dB per second). */
const HOLD_SECONDS = 1.5;
const HOLD_FALL = 20;
const LEVEL_FALL = 30;

/** One bar of a level meter, in dB. */
export interface MeterBar {
  level: number;
  /** The peak line. */
  held: number;
  /** Seconds the line still sticks. */
  hold: number;
}

export const SILENT_METER: MeterBar = { level: METER_MIN_DB, held: METER_MIN_DB, hold: 0 };

/** Moves a meter bar on by `seconds`: jumps up to a new peak (0–1), else falls; the line sticks first. */
export function meterStep(bar: MeterBar, peak: number, seconds: number): MeterBar {
  const db = peak > 0 ? Math.max(METER_MIN_DB, 20 * Math.log10(peak)) : METER_MIN_DB;
  const level = Math.max(db, bar.level - LEVEL_FALL * seconds);
  if (db > METER_MIN_DB && db >= bar.held) return { level, held: db, hold: HOLD_SECONDS };
  if (bar.hold > seconds) return { level, held: bar.held, hold: bar.hold - seconds };
  return { level, held: Math.max(level, bar.held - HOLD_FALL * (seconds - bar.hold)), hold: 0 };
}

/** Height (0–1) of a dB value on the meter. */
export const meterHeight = (db: number) =>
  Math.min(1, Math.max(0, (db - METER_MIN_DB) / (METER_MAX_DB - METER_MIN_DB)));

/**
 * The range a followed sound has moved in lately, which creeps inwards so it keeps up when
 * the sound gets louder or quieter, and how strongly it is moving, eased so it swells and
 * fades rather than flickers.
 */
export interface Swing {
  low: number;
  high: number;
  activity: number;
}
export const NEW_SWING: Swing = { low: 1, high: 0, activity: 0.5 };

/** Easing of the activity per step (20 a second): it still pulses, but takes the edge off single frames. */
const SWING_RISE = 0.4;
const SWING_FALL = 0.2;

/** Below this display level a followed sound counts as silent. */
const SWING_SILENT = 0.02;

/** How strongly a followed sound moves now (0–1), scaled to its own recent range; 0.5 while it barely moves, 0 while it is silent. */
export function swingStep(swing: Swing, level: number): { swing: Swing; activity: number } {
  const low = Math.min(level, swing.low + 0.002);
  const high = Math.max(level, swing.high - 0.002);
  const target = level < SWING_SILENT ? 0 : high - low > 0.02 ? (level - low) / (high - low) : 0.5;
  const activity = smooth(swing.activity, target, SWING_RISE, SWING_FALL);
  return { swing: { low, high, activity }, activity };
}
