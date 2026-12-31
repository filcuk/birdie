// How the reels of the chosen mix's cassette turn (ModePicker): with playing time, so they
// go round while it plays, faster or slower with the speed, and wind back and forth when
// the playhead is moved; and how the tape goes from one to the other. Pure, so it can be tested.

/** Degrees per second of playing time; anticlockwise, as tape runs from left to right. */
export const TURN = -72;
/** Most they turn in a sixtieth of a second. The hubs look the same every 60°, so past 30° they would seem to turn back. */
const FASTEST = 22;
/** Most that is still to be wound, so they stop soon after a long jump. */
const SLACK = 540;
/** Share of what is left that they turn in a sixtieth of a second. */
const EASE = 0.2;

export interface Reels {
  angle: number;
  /** Degrees still to be wound. */
  left: number;
}

export const STILL: Reels = { angle: 0, left: 0 };

/** The reels `seconds` later, after the playhead moved by `moved` seconds of playing time. */
export function windReels(reels: Reels, moved: number, seconds: number): Reels {
  const left = Math.max(-SLACK, Math.min(SLACK, reels.left + moved * TURN));
  if (Math.abs(left) < 0.01) return { angle: reels.angle, left: 0 };
  const frames = Math.min(6, seconds * 60);
  const most = FASTEST * frames;
  const step = Math.max(-most, Math.min(most, left * (1 - (1 - EASE) ** frames)));
  return { angle: (reels.angle + step) % 360, left: left - step };
}

/** Playing time in which the tape runs from one reel to the other, in seconds. */
export const TAPE = 3600;
/** Radius of a reel with all of the tape on it and with none, in rem; in proportion to a real one. */
export const FULL = 1.5;
export const EMPTY = 0.52;

export interface Tape {
  /** How much has run over to the right reel, in seconds of playing time. */
  run: number;
  /** The same as shown, which follows quickly after a jump. */
  shown: number;
}

export const REWOUND: Tape = { run: 0, shown: 0 };

/**
 * The tape `seconds` later, after the playhead moved by `moved`. Run out, it stays so while the
 * reels go on turning; moving the playhead back winds it back at once, from wherever it is.
 */
export function runTape(tape: Tape, moved: number, seconds: number): Tape {
  const run = Math.max(0, Math.min(TAPE, tape.run + moved));
  const rest = (run - tape.shown) * (1 - EASE) ** Math.min(60, seconds * 60);
  return { run, shown: Math.abs(rest) < 0.5 ? run : run - rest };
}

/** The radius of the tape on each reel, in rem. The tape covers the same area wherever it is. */
export function packs(tape: Tape): { left: number; right: number } {
  const radius = (share: number) => Math.sqrt(EMPTY ** 2 + (FULL ** 2 - EMPTY ** 2) * share);
  return { left: radius(1 - tape.shown / TAPE), right: radius(tape.shown / TAPE) };
}
