import { describe, expect, it } from 'vitest';
import { audioAt, clampSpeed, MAX_SPEED, MIN_SPEED, playingAt, reanchor, stepSpeed, type Anchor } from './clock';
import { DriftQueue } from './modulation';
import { CallQueue, LOOKAHEAD_SECONDS } from './scheduler';
import { seededRng } from '../synth/util';

describe('playing time', () => {
  it('runs at the speed and converts both ways', () => {
    const a: Anchor = { audio: 10, playing: 4, speed: 2 };
    expect(playingAt(a, 13)).toBe(10);
    expect(audioAt(a, 10)).toBe(13);
  });

  it('carries on from where it was when the speed changes', () => {
    let a: Anchor = { audio: 0, playing: 0, speed: 1 };
    a = reanchor(a, 10, 3);
    expect(playingAt(a, 10)).toBe(10);
    expect(playingAt(a, 12)).toBe(16);
    a = reanchor(a, 12, 0.5);
    expect(playingAt(a, 14)).toBe(17);
  });

  it('stands still through a pause', () => {
    const a: Anchor = { audio: 0, playing: 0, speed: 2 };
    // Paused at audio 5, played again at audio 20.
    const resumed = { ...reanchor(a, 5), audio: 20 };
    expect(playingAt(resumed, 20)).toBe(10);
    expect(playingAt(resumed, 21)).toBe(12);
  });

  it('steps through the speeds and stops at the ends', () => {
    expect(stepSpeed(1, 1)).toBe(1.5);
    expect(stepSpeed(1, -1)).toBe(0.75);
    expect(stepSpeed(MAX_SPEED, 1)).toBe(MAX_SPEED);
    expect(stepSpeed(MIN_SPEED, -1)).toBe(MIN_SPEED);
    expect(stepSpeed(1.2, 1)).toBe(1.5);
    expect(clampSpeed(10)).toBe(MAX_SPEED);
    expect(clampSpeed(0)).toBe(MIN_SPEED);
  });
});

describe('lookahead passed to refill', () => {
  it('plans calls that far ahead', () => {
    const q = new CallQueue(3, { busiestGap: 3, quietestGap: 60 }, seededRng(1));
    q.reset(100, 0);
    const calls = q.refill(0, undefined, LOOKAHEAD_SECONDS * 3);
    expect(calls.at(-1)!.time).toBeGreaterThan(LOOKAHEAD_SECONDS);
    expect(calls.at(-1)!.time).toBeLessThanOrEqual(LOOKAHEAD_SECONDS * 3);
  });

  it('plans drift that far ahead', () => {
    const q = new DriftQueue({ range: [0, 1], seconds: [2, 4] }, seededRng(1));
    q.start(0);
    q.refill(0, LOOKAHEAD_SECONDS * 3);
    expect(q.plannedUntil).toBeGreaterThan(LOOKAHEAD_SECONDS * 2);
    expect(q.plannedUntil).toBeLessThanOrEqual(LOOKAHEAD_SECONDS * 3);
  });
});
