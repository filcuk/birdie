import { describe, expect, it } from 'vitest';
import { EMPTY, FULL, packs, REWOUND, runTape, STILL, TAPE, TURN, windReels, type Reels } from './reels';

const FRAME = 1 / 60;
/** Turns the reels for a number of frames, and how far they went in each. */
function run(reels: Reels, frames: number, moved: number) {
  const steps: number[] = [];
  for (let i = 0; i < frames; i++) {
    const next = windReels(reels, moved, FRAME);
    steps.push(reels.left + moved * TURN - next.left);
    reels = next;
  }
  return { reels, steps };
}

describe('cassette reels', () => {
  it('stand still while nothing moves', () => {
    expect(windReels(STILL, 0, FRAME)).toEqual(STILL);
  });

  it('turn evenly with playing time, and faster at a higher speed', () => {
    expect(run(STILL, 120, FRAME).steps.at(-1)).toBeCloseTo(TURN * FRAME, 3);
    expect(run(STILL, 120, 2 * FRAME).steps.at(-1)).toBeCloseTo(2 * TURN * FRAME, 3);
  });

  it('wind the other way when the playhead goes back, by as much as it moved', () => {
    const back = windReels(STILL, -5, FRAME);
    expect(back.angle).toBeGreaterThan(0);
    const { reels, steps } = run(back, 120, 0);
    expect(back.angle + steps.reduce((a, b) => a + b, 0)).toBeCloseTo(-5 * TURN, 0);
    expect(reels.left).toBe(0);
  });

  it('never seem to turn backwards, and stop within a second of a long jump', () => {
    const { reels, steps } = run(windReels(STILL, 3600, FRAME), 60, 0);
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(30);
    expect(Math.abs(reels.left)).toBeLessThan(1);
  });
});

describe('the tape', () => {
  it('starts on the left reel and has run over to the right one after an hour', () => {
    expect(packs(REWOUND)).toEqual({ left: FULL, right: EMPTY });
    const half = packs(runTape(REWOUND, TAPE / 2, 10));
    expect(half.left).toBeCloseTo(half.right, 5);
    expect(packs(runTape(REWOUND, TAPE, 10))).toEqual({ left: EMPTY, right: FULL });
  });

  it('stays run out while it plays on, and winds back at once from there', () => {
    let tape = runTape(REWOUND, 3 * TAPE, 10);
    expect(tape.run).toBe(TAPE);
    tape = runTape(tape, -600, 10);
    expect(tape).toEqual({ run: TAPE - 600, shown: TAPE - 600 });
    expect(runTape(tape, -2 * TAPE, 10).run).toBe(0);
  });

  it('follows a jump smoothly', () => {
    const tape = runTape(REWOUND, 1800, FRAME);
    expect(tape.shown).toBeGreaterThan(0);
    expect(tape.shown).toBeLessThan(900);
  });
});
