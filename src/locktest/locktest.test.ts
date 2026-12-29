import { describe, expect, it } from 'vitest';
import { planChirps } from './chirps';
import { summarize, type Heartbeat } from './report';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

describe('planChirps', () => {
  it('stays inside the window, in order, with gaps in range', () => {
    const chirps = planChirps(10, 100, seeded(1), { minGap: 2, maxGap: 8 });
    expect(chirps.length).toBeGreaterThan(0);
    let prev = 10;
    for (const c of chirps) {
      expect(c.time - prev).toBeGreaterThanOrEqual(2);
      expect(c.time - prev).toBeLessThanOrEqual(8);
      expect(c.time).toBeLessThanOrEqual(100);
      expect(Math.abs(c.pan)).toBeLessThanOrEqual(0.9);
      prev = c.time;
    }
  });

  it('returns nothing when the window is shorter than the minimum gap', () => {
    expect(planChirps(10, 11, seeded(2), { minGap: 2, maxGap: 8 })).toEqual([]);
  });
});

const beat = (s: number, audio: number, over: Partial<Heartbeat> = {}): Heartbeat => ({
  wall: s * 1000,
  audio,
  state: 'running',
  visible: false,
  lead: 80,
  paused: false,
  ...over,
});

describe('summarize', () => {
  it('reports no data for fewer than two beats', () => {
    expect(summarize([beat(0, 0)]).verdict).toBe('no data');
  });

  it('passes a healthy 30 minute hidden session', () => {
    const beats = Array.from({ length: 31 }, (_, i) => beat(i * 60, i * 60));
    const s = summarize(beats);
    expect(s.verdict).toBe('pass');
    expect(s.hiddenSeconds).toBe(1800);
    expect(s.maxGapSeconds).toBe(60);
  });

  it('is too short when hidden for less than 30 minutes', () => {
    expect(summarize([beat(0, 0), beat(600, 600)]).verdict).toBe('too short');
  });

  it('fails when the audio clock stalls', () => {
    const s = summarize([beat(0, 0), beat(1800, 600)]);
    expect(s.driftSeconds).toBe(1200);
    expect(s.verdict).toBe('fail');
  });

  it('fails when the call queue ran dry', () => {
    const s = summarize([beat(0, 0, { lead: 0 }), beat(900, 900, { lead: -30 }), beat(1800, 1800)]);
    expect(s.minLeadSeconds).toBe(-30);
    expect(s.verdict).toBe('fail');
  });

  it('leaves user pauses out', () => {
    const s = summarize([
      beat(0, 0),
      beat(900, 900, { paused: true, state: 'suspended' }),
      beat(1500, 900),
      beat(2400, 1800),
    ]);
    expect(s.wallSeconds).toBe(1800);
    expect(s.driftSeconds).toBe(0);
    expect(s.verdict).toBe('pass');
  });

  it('ignores the lead of the first beat', () => {
    const s = summarize([beat(0, 0, { lead: 0 }), beat(1800, 1800)]);
    expect(s.verdict).toBe('pass');
  });
});
