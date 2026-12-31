import { describe, expect, it } from 'vitest';
import { MODES_BY_ID } from '../../../src/data/modes';
import { modeGroups } from '../../../src/state/mix';
import { background } from './dsp';
import { analyse, parseComposition, recordedFiles, scoreOf, seeded, simulate, type Composition } from './orchestra';

const forest = () => modeGroups(MODES_BY_ID.get('forest')!);
const lengths = (sound: string) => recordedFiles(sound).map(() => 3);
const clipSeconds = Object.fromEntries(['birds-blackbird-song', 'birds-blackbird-chirp', 'birds-robin-song', 'birds-robin-chirp', 'birds-wren-song', 'birds-great-tit-song'].map((s) => [s, lengths(s)]));

function comp(calls: [string, number, number][], length = 60): Composition {
  return {
    kind: 'birdie-composition',
    version: 1,
    made: '',
    browser: '',
    length,
    mix: { name: '', groups: [] },
    rows: [],
    calls: calls.map(([sound, time, duration]) => ({ group: 'g', label: sound, sound, clip: 1, file: 'f', time, duration })),
    beds: [],
    notes: [],
    reports: [],
  };
}

describe('orchestra', () => {
  it('repeats a seeded run exactly', () => {
    const a = seeded(7);
    const b = seeded(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seeded(8)()).not.toBe(seeded(7)());
  });

  it('plays a mode out like the engine', () => {
    const run = simulate(forest(), { minutes: 10, seed: 1, clipSeconds, mixName: 'Forest' });
    expect(run.length).toBe(600);
    expect(run.calls.length).toBeGreaterThan(20);
    expect(run.calls.every((c, i) => i === 0 || c.time >= run.calls[i - 1].time)).toBe(true);
    expect(run.calls.every((c) => c.time >= 0 && c.time < 600 && c.clip >= 1)).toBe(true);
    expect(new Set(run.calls.map((c) => c.sound))).toContain('birds-blackbird-song');
    expect(run.beds.map((b) => b.sound).sort()).toEqual(['trees-deep-canopy', 'trees-rustling-leaves', 'wind-light-breeze']);
    expect(simulate(forest(), { minutes: 10, seed: 1, clipSeconds, mixName: 'Forest' })).toEqual(run);
    // Songs come in bouts: within a voice, gaps of one song plus a pause, then long rests.
    const songs = analyse(run).lines.find((l) => l.key.endsWith('birds-blackbird-song'))!;
    expect(songs.bouts.largest).toBeGreaterThan(1);
  });

  it('quietens the village birds while someone passes', () => {
    const village = modeGroups(MODES_BY_ID.get('village')!);
    let [near, far] = [0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const { calls } = simulate(village, { minutes: 60, seed, clipSeconds, mixName: '' });
      const walks = calls.filter((c) => c.sound === 'human-walking-gravel');
      const songs = calls.filter((c) => c.sound.startsWith('birds-') && c.sound.endsWith('-song'));
      for (const w of walks) {
        near += songs.filter((c) => c.time > w.time + 5 && c.time < w.time + 20).length;
        far += songs.filter((c) => c.time > w.time - 20 && c.time < w.time - 5).length;
      }
    }
    expect(near).toBeLessThan(0.45 * far);
  });

  it('silences the birds and frogs by the campfire after a bang', () => {
    const campfire = modeGroups(MODES_BY_ID.get('campfire')!);
    const shy = ['birds-blackbird-song', 'frogs-croak', 'frogs-chirp'];
    const lengths = Object.fromEntries(shy.map((s) => [s, recordedFiles(s).map(() => 3)]));
    let [bangs, before, after] = [0, 0, 0];
    for (let seed = 1; seed <= 30; seed++) {
      const { calls } = simulate(campfire, { minutes: 60, seed, clipSeconds: lengths, mixName: '' });
      for (const b of calls.filter((c) => c.sound === 'human-camping-fire-bang')) {
        bangs++;
        before += calls.filter((c) => shy.includes(c.sound) && c.time > b.time - 13 && c.time < b.time).length;
        after += calls.filter((c) => shy.includes(c.sound) && c.time > b.time && c.time < b.time + 13).length;
      }
    }
    expect(bangs).toBeGreaterThan(150);
    expect(after).toBeLessThan(0.35 * before);
  });

  it('reads compositions and turns away anything else', () => {
    const c = comp([['a', 5, 1], ['a', 1, 1]]);
    expect(parseComposition(JSON.stringify(c))!.calls.map((e) => e.time)).toEqual([1, 5]);
    expect(parseComposition('{"kind":"other"}')).toBeNull();
    expect(parseComposition('not json')).toBeNull();
    const broken = { ...c, calls: [{ sound: 'a', time: 'x' }, ...c.calls] };
    expect(parseComposition(JSON.stringify(broken))!.calls).toHaveLength(2);
  });

  it('keeps what it takes to play a whole session, where there is any', () => {
    const older = parseComposition(JSON.stringify(comp([['a', 1, 1]])))!;
    expect('performance' in older).toBe(false);
    expect(scoreOf(older)).toBeNull();
    const mixes = [{ time: 0, groups: forest(), solo: [] }];
    const newer = parseComposition(JSON.stringify({ ...older, performance: { sampleRate: 48000, soundVersion: 'x', beds: [], mixes } }))!;
    const score = scoreOf(newer)!;
    expect(score).toMatchObject({ length: 60, sampleRate: 48000, soundVersion: 'x' });
    expect(score.mixes[0].groups).toHaveLength(forest().length);
    expect(scoreOf(newer)).toBe(score);
    expect(scoreOf(simulate(forest(), { minutes: 1, seed: 1, clipSeconds, mixName: '' }))).toBeNull();
  });

  it('measures gaps, bouts, overlaps and silences', () => {
    const o = analyse(comp([['a', 0, 2], ['a', 4, 2], ['a', 30, 2], ['b', 5, 10]], 60));
    const a = o.lines.find((l) => l.key === 'g/a')!;
    expect(a.perMinute).toBe(3);
    expect(a.gaps).toEqual({ shortest: 4, median: 15, longest: 26 });
    expect(a.bouts).toEqual({ count: 2, median: 1.5, largest: 2 });
    expect(o.mostAtOnce).toBe(2);
    expect(o.overlapping).toBeCloseTo(1 / 60);
    expect(o.sounding).toBeCloseTo((2 + 11 + 2) / 60);
    expect(o.longestSilence).toEqual({ start: 32, length: 28 });
    expect(o.perMinute).toEqual([4]);
  });

  it('tells a clean call from a noisy one', () => {
    const rate = 1000;
    const clean = new Float32Array(rate).map((_, i) => (i > 400 && i < 600 ? 0.5 * Math.sin(i) : 0.001 * Math.sin(i * 3)));
    const noisy = clean.map((x, i) => x + 0.05 * Math.sin(i * 7));
    expect(background(clean, rate).gap).toBeGreaterThan(40);
    expect(background(noisy, rate).gap).toBeLessThan(25);
  });
});
