// How the reels of the chosen mix's cassette turn (ModePicker): with playing time, so they
// go round while it plays, faster or slower with the speed, and wind back and forth when
// the playhead is moved. Pure, so it can be tested.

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
