import { describe, expect, it } from 'vitest';
import { ACCENTS, SOUNDS } from '../data/sounds';
import { gainForSlider, limiterMakeup, meanGapForSlider, peakGuardCurve, softPeak } from './curves';
import { CallQueue, LOOKAHEAD_SECONDS, pickClip } from './scheduler';
import { seededRng } from '../synth/util';

const timing = { busiestGap: 3, quietestGap: 60 };

describe('curves', () => {
  it('maps the slider ends to silence and full level', () => {
    expect(gainForSlider(0)).toBe(0);
    expect(gainForSlider(100)).toBe(1);
    expect(gainForSlider(150)).toBe(1);
    expect(gainForSlider(-5)).toBe(0);
  });

  it('knows the boost browsers add to the limiter (about 3.4 dB)', () => {
    expect(20 * Math.log10(limiterMakeup())).toBeCloseTo(3.42, 2);
  });

  it('guards peaks without touching normal levels', () => {
    expect(softPeak(0.5)).toBe(0.5);
    expect(softPeak(-0.8)).toBe(-0.8);
    const curve = peakGuardCurve();
    expect(curve[(curve.length - 1) / 2]).toBe(0);
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1]);
    expect(Math.max(...curve)).toBeLessThanOrEqual(1);
    expect(Math.min(...curve)).toBeGreaterThanOrEqual(-1);
  });

  it('gets busier as the slider rises', () => {
    expect(meanGapForSlider(0, timing)).toBe(Infinity);
    expect(meanGapForSlider(100, timing)).toBeCloseTo(3);
    expect(meanGapForSlider(1, timing)).toBeLessThan(60);
    expect(meanGapForSlider(30, timing)).toBeGreaterThan(meanGapForSlider(70, timing));
  });
});

describe('pickClip', () => {
  it('never repeats the previous clip when there is a choice', () => {
    const rng = seededRng(7);
    let prev = -1;
    for (let i = 0; i < 500; i++) {
      const clip = pickClip(4, prev, rng);
      expect(clip).not.toBe(prev);
      expect(clip).toBeGreaterThanOrEqual(0);
      expect(clip).toBeLessThan(4);
      prev = clip;
    }
  });

  it('uses every clip', () => {
    const rng = seededRng(3);
    const seen = new Set<number>();
    let prev = -1;
    for (let i = 0; i < 100; i++) seen.add((prev = pickClip(4, prev, rng)));
    expect(seen.size).toBe(4);
  });

  it('returns the only clip when there is one', () => {
    expect(pickClip(1, 0, seededRng(1))).toBe(0);
  });
});

/** Runs a queue the way the engine does: refill every `step` seconds for `seconds`. */
function run(queue: CallQueue, seconds: number, step = 5, start = 0) {
  const calls = [];
  for (let now = start; now < start + seconds; now += step) calls.push(...queue.refill(now));
  return calls;
}

describe('CallQueue', () => {
  it('plays nothing when the slider is 0', () => {
    const q = new CallQueue(4, timing, seededRng(1));
    q.reset(0, 0);
    expect(run(q, 600)).toEqual([]);
  });

  it('plays more often as the slider rises', () => {
    const count = (value: number) => {
      const q = new CallQueue(4, timing, seededRng(2));
      q.reset(value, 0);
      return run(q, 3600).length;
    };
    const low = count(20);
    const mid = count(60);
    const high = count(100);
    expect(low).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(mid);
    // Around the expected mean at full slider: 3600 s / 3 s.
    expect(high).toBeGreaterThan(900);
    expect(high).toBeLessThan(1500);
  });

  it('keeps calls in order, in the future and within the lookahead', () => {
    const q = new CallQueue(4, timing, seededRng(4));
    q.reset(80, 0);
    let last = 0;
    for (let now = 0; now < 600; now += 5) {
      for (const c of q.refill(now)) {
        expect(c.time).toBeGreaterThan(now);
        expect(c.time).toBeLessThanOrEqual(now + LOOKAHEAD_SECONDS);
        expect(c.time).toBeGreaterThan(last);
        last = c.time;
      }
    }
  });

  it('never schedules the same call twice across refills', () => {
    const q = new CallQueue(4, timing, seededRng(5));
    q.reset(100, 0);
    const times = run(q, 600).map((c) => c.time);
    expect(new Set(times).size).toBe(times.length);
  });

  it('survives refills that are far apart, as with throttled timers', () => {
    const q = new CallQueue(4, timing, seededRng(6));
    q.reset(100, 0);
    const calls = run(q, 3600, 60);
    // Every minute is covered because the lookahead is longer than the gap between refills.
    for (let minute = 1; minute < 59; minute++) {
      expect(calls.some((c) => c.time >= minute * 60 && c.time < (minute + 1) * 60)).toBe(true);
    }
  });

  it('starts as if it had been going for a while: no silence, no rush', () => {
    // Starts of many voices together: every 10 s should bring about as many calls as any other.
    const rng = seededRng(5);
    const slots = Array(9).fill(0);
    const voices = 6000;
    for (let i = 0; i < voices; i++) {
      const q = new CallQueue(4, timing, rng);
      q.reset(50, 0);
      for (const c of q.refill(0)) slots[Math.min(8, Math.floor(c.time / 10))]++;
    }
    const expected = (voices * 10) / meanGapForSlider(50, timing);
    for (const n of slots) expect(Math.abs(n / expected - 1)).toBeLessThan(0.06);
  });

  it('keeps to the intended average gap, also for rare calls', () => {
    const rare = { busiestGap: 15, quietestGap: 180 };
    for (const value of [10, 30, 100]) {
      const q = new CallQueue(4, rare, seededRng(3));
      q.reset(value, 0);
      let count = 0;
      const seconds = 200_000;
      for (let now = 0; now < seconds; now += 5) count += q.refill(now).length;
      const mean = meanGapForSlider(value, rare);
      expect(Math.abs(seconds / count / mean - 1)).toBeLessThan(0.05);
    }
  });

  it('varies gaps, pan, level and pitch', () => {
    const q = new CallQueue(4, timing, seededRng(8));
    q.reset(100, 0);
    const calls = run(q, 600);
    const gaps = calls.slice(1).map((c, i) => c.time - calls[i].time);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
    expect(new Set(calls.map((c) => c.pan.toFixed(2))).size).toBeGreaterThan(10);
    for (const c of calls) {
      expect(Math.abs(c.pan)).toBeLessThanOrEqual(0.8);
      expect(c.gain).toBeGreaterThanOrEqual(0.6);
      expect(c.gain).toBeLessThanOrEqual(1);
      expect(c.rate).toBeGreaterThanOrEqual(0.94);
      expect(c.rate).toBeLessThanOrEqual(1.06);
    }
  });

  it('restarts from the current time after a slider change', () => {
    const q = new CallQueue(4, timing, seededRng(9));
    q.reset(100, 0);
    q.refill(0);
    q.reset(100, 30);
    const calls = q.refill(30);
    expect(calls[0].time).toBeGreaterThan(30);
    expect(calls.at(-1)!.time).toBeLessThanOrEqual(30 + LOOKAHEAD_SECONDS);
  });

  it('gathers calls where the gate lets them through, without repeating clips', () => {
    const q = new CallQueue(3, timing, seededRng(9));
    q.reset(100, 0, 2);
    // Open for the first half of every 20 seconds.
    const chance = (t: number) => (t % 20 < 10 ? 1 : 0);
    const calls = [];
    for (let now = 0; now < 600; now += 5) calls.push(...q.refill(now, { until: now + 60, chance }));
    expect(calls.length).toBeGreaterThan(100);
    let prev = -1;
    for (const c of calls) {
      expect(c.time % 20).toBeLessThan(10);
      expect(c.clip).not.toBe(prev);
      prev = c.clip;
    }
  });

  it('plans nothing past what the gate knows', () => {
    const q = new CallQueue(3, timing, seededRng(9));
    q.reset(100, 0);
    const calls = q.refill(0, { until: 30, chance: () => 1 });
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c.time).toBeLessThanOrEqual(30);
  });

  it('stops after the slider goes to 0', () => {
    const q = new CallQueue(4, timing, seededRng(10));
    q.reset(100, 0);
    q.refill(0);
    q.reset(0, 10);
    expect(run(q, 300, 5, 10)).toEqual([]);
  });
});

describe('accents', () => {
  it('belong to a bed, and are not voices of their own', () => {
    const used = SOUNDS.flatMap((s) => (s.type === 'bed' ? (s.accents ?? []) : []));
    expect([...used].sort()).toEqual(ACCENTS.map((a) => a.id).sort());
    for (const a of ACCENTS) expect(SOUNDS.some((s) => s.id === a.id)).toBe(false);
  });

  it('leaves minutes between two bangs in the campfire', () => {
    const { timing } = ACCENTS.find((a) => a.id === 'human-camping-fire-bang')!;
    const q = new CallQueue(8, timing, seededRng(15));
    q.reset(100, 0);
    const times = run(q, 36_000).map((c) => c.time);
    expect(times.length).toBeGreaterThan(60);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(150);
  });
});

describe('CallQueue patterns', () => {
  const song = { busiestGap: 6, quietestGap: 90, pattern: 'bouts' as const };
  const calls = { busiestGap: 4, quietestGap: 60, pattern: 'runs' as const };
  const lengths = [2, 2.6, 3.1, 1.8];

  it('keeps to the slider average in bouts and runs', () => {
    for (const t of [song, calls]) {
      for (const value of [20, 60, 100]) {
        const q = new CallQueue(4, t, seededRng(11), undefined, lengths.map((s) => s / 3));
        q.reset(value, 0);
        let count = 0;
        const seconds = 400_000;
        for (let now = 0; now < seconds; now += 5) count += q.refill(now).length;
        expect(Math.abs(seconds / count / meanGapForSlider(value, t) - 1)).toBeLessThan(0.08);
      }
    }
  });

  it('sings from one perch at a time, never over its own last song, with rests between bouts', () => {
    const q = new CallQueue(4, song, seededRng(12), undefined, lengths);
    q.reset(80, 0);
    const all = run(q, 3600);
    const pairs = all.slice(1).map((c, i) => [all[i], c] as const);
    const close = pairs.filter(([a, b]) => Math.abs(a.pan - b.pan) < 0.1).length;
    // Scattered calls land within 0.1 of each other about 6 % of the time.
    expect(close / pairs.length).toBeGreaterThan(0.4);
    for (const [a, b] of pairs) {
      if (Math.abs(a.pan - b.pan) < 0.1) expect(b.time - a.time).toBeGreaterThanOrEqual(lengths[a.clip] / a.rate - 1e-9);
    }
    const mean = meanGapForSlider(80, song);
    expect(pairs.some(([a, b]) => b.time - a.time > 2 * mean)).toBe(true);
    // Calls between the rests come quicker than the average.
    expect(pairs.filter(([a, b]) => b.time - a.time < mean).length).toBeGreaterThan(pairs.length / 2);
  });

  it('lets a neighbour answer from elsewhere now and then', () => {
    const q = new CallQueue(4, song, seededRng(13), undefined, lengths);
    q.reset(100, 0);
    const all = run(q, 3600);
    // A to B to A: two perches taking turns.
    const turns = all.slice(2).filter((c, i) => Math.abs(c.pan - all[i].pan) < 0.1 && Math.abs(c.pan - all[i + 1].pan) >= 0.5);
    expect(turns.length).toBeGreaterThan(5);
  });

  it('repeats a call within a run more often than by chance', () => {
    const q = new CallQueue(4, calls, seededRng(14), undefined, [0.4, 0.5, 0.3, 0.6]);
    q.reset(100, 0);
    const all = run(q, 3600);
    const same = all.slice(1).filter((c, i) => c.clip === all[i].clip).length;
    expect(same / (all.length - 1)).toBeGreaterThan(0.3);
  });
});

describe('phrases', () => {
  const guitar = SOUNDS.find((s) => s.id === 'human-camping-guitar')!;
  if (guitar.type !== 'call') throw new Error('The guitar is a call');
  const { timing, files } = guitar;
  const played = (value: number, seconds: number, seed = 31) => {
    const q = new CallQueue(files.length, timing, seededRng(seed));
    q.reset(value, 0);
    return run(q, seconds);
  };
  /** Notes grouped wherever there is a rest. */
  const phrases = (all: ReturnType<typeof run>) =>
    all.reduce<(typeof all)[]>((out, n, i) => {
      if (i === 0 || n.time - all[i - 1].time >= 5) out.push([]);
      out.at(-1)!.push(n);
      return out;
    }, []).slice(0, -1);

  it('plays 3 to 8 notes at their recorded pitch, then rests, and settles on a home note', () => {
    const all = phrases(played(60, 7200));
    expect(all.length).toBeGreaterThan(100);
    for (const p of all) {
      expect(p.length).toBeGreaterThanOrEqual(3);
      expect(p.length).toBeLessThanOrEqual(8);
      expect(timing.home).toContain(p.at(-1)!.clip);
      expect(p.every((n) => n.rate === 1 && n.pan === 0 && n.clip >= 0 && n.clip < files.length)).toBe(true);
    }
  });

  it('mostly moves by small steps, and does not repeat itself', () => {
    const all = phrases(played(60, 7200));
    const steps = all.flatMap((p) => p.slice(1).map((n, i) => Math.abs(n.clip - p[i].clip)));
    expect(steps.filter((s) => s <= 2).length / steps.length).toBeGreaterThan(0.7);
    const tunes = all.map((p) => p.map((n) => n.clip).join());
    expect(new Set(tunes).size / tunes.length).toBeGreaterThan(0.85);
  });

  it('keeps to the slider average', () => {
    for (const value of [10, 60, 100]) {
      const count = played(value, 100_000).length;
      expect(Math.abs(100_000 / count / meanGapForSlider(value, timing) - 1)).toBeLessThan(0.08);
    }
  });

  it('plays the same however often the queue is refilled', () => {
    const at = (every: number) => {
      const q = new CallQueue(files.length, timing, seededRng(32));
      q.reset(60, 0);
      const out = [];
      for (let now = 0; now < 1000; now += every) out.push(...q.refill(now));
      return out.slice(0, 60);
    };
    expect(at(1)).toEqual(at(40));
  });
});

describe('birds that sing like their species', () => {
  const base = { busiestGap: 8, quietestGap: 90, pattern: 'bouts' as const, songPause: [2, 5] as [number, number], pitchSpread: 0.015 };
  const lengths = [1.7, 1.8, 1.6, 2, 1.9, 1.7];
  /** Songs by the same bird: calls whose pan is close to the one before. */
  const sameBird = (all: ReturnType<typeof run>) => all.slice(1).map((c, i) => [all[i], c] as const).filter(([a, b]) => Math.abs(a.pan - b.pan) < 0.1);

  it('keeps one song type for a run when the species repeats, and changes every song when it does not', () => {
    const repeats = new CallQueue(6, { ...base, repertoire: 'repeats', runSongs: [5, 40] }, seededRng(21), undefined, lengths);
    const varied = new CallQueue(6, base, seededRng(21), undefined, lengths);
    for (const q of [repeats, varied]) q.reset(100, 0);
    const same = (q: CallQueue) => {
      const pairs = sameBird(run(q, 7200));
      return pairs.filter(([a, b]) => a.clip === b.clip).length / pairs.length;
    };
    expect(same(repeats)).toBeGreaterThan(0.75);
    expect(same(varied)).toBe(0);
  });

  it('sings runs of the length given', () => {
    const q = new CallQueue(6, { ...base, repertoire: 'repeats', runSongs: [5, 40], answers: false }, seededRng(22), undefined, lengths);
    q.reset(100, 0);
    const clips = run(q, 36_000).map((c) => c.clip);
    const runs: number[] = [];
    for (const [i, c] of clips.entries()) {
      if (i > 0 && c === clips[i - 1]) runs[runs.length - 1]++;
      else runs.push(1);
    }
    // The first and last runs are cut by the start and end; another bird may break one up.
    const inner = runs.slice(1, -1);
    expect(Math.max(...inner)).toBeLessThanOrEqual(40);
    expect(inner.filter((n) => n >= 5).length / inner.length).toBeGreaterThan(0.6);
  });

  it('pauses between songs as long as the species does, whatever the slider', () => {
    for (const value of [30, 100]) {
      const q = new CallQueue(6, { ...base, answers: false }, seededRng(23), undefined, lengths);
      q.reset(value, 0);
      const pauses = sameBird(run(q, 36_000))
        .map(([a, b]) => b.time - a.time - lengths[a.clip] / a.rate)
        .filter((p) => p < 5 + 1e-9);
      expect(pauses.length).toBeGreaterThan(50);
      for (const p of pauses) expect(p).toBeGreaterThanOrEqual(2 - 1e-9);
    }
  });

  it('lets no neighbour answer when the species does not', () => {
    const q = new CallQueue(6, { ...base, answers: false }, seededRng(24), undefined, lengths);
    q.reset(100, 0);
    const all = run(q, 3600);
    const turns = all.slice(2).filter((c, i) => Math.abs(c.pan - all[i].pan) < 0.1 && Math.abs(c.pan - all[i + 1].pan) >= 0.5);
    expect(turns).toHaveLength(0);
  });

  it('keeps every bird within 1.5 % of its recording, and a little more with the change between songs', () => {
    for (const s of SOUNDS.filter((s) => s.category === 'birds' && s.type === 'call')) {
      if (s.type !== 'call') continue;
      expect(s.timing.pitchSpread, s.id).toBe(0.015);
      const q = new CallQueue(Math.max(1, s.files.length), s.timing, seededRng(25), undefined, s.files.map(() => 2));
      q.reset(100, 0);
      // The bird's own pitch times the change between songs (a tenth of it).
      for (const c of run(q, 3600)) expect(Math.abs(c.rate - 1), s.id).toBeLessThan(1.015 * 1.0015 - 1 + 1e-9);
    }
  });

  it('gives every bird song timing of its own species', () => {
    const songs = SOUNDS.filter((s) => s.category === 'birds' && s.id.endsWith('-song'));
    expect(songs.length).toBeGreaterThan(3);
    for (const s of songs) if (s.type === 'call') expect(s.timing.songPause, s.id).toBeDefined();
    const greatTit = SOUNDS.find((s) => s.id === 'birds-great-tit-song');
    expect(greatTit?.type === 'call' && greatTit.timing.repertoire).toBe('repeats');
  });
});
