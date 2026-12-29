import { describe, expect, it } from 'vitest';
import { displayLevel, smooth } from '../components/visualiser';
import { VOICES, VOICES_BY_ID } from '../data/catalogue';
import { SOUNDS } from '../data/sounds';
import {
  addChannel,
  DEFAULT_MIX,
  FREQUENCY_RATE,
  parseMix,
  removeChannel,
  serializeMix,
  toVoiceMix,
  updateChannel,
} from './mix';

describe('catalogue', () => {
  it('has unique voice IDs', () => {
    expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length);
  });

  it('only defines engine sounds for catalogued voices of the same category and kind', () => {
    for (const s of SOUNDS) {
      const voice = VOICES_BY_ID.get(s.id);
      expect(voice, s.id).toBeDefined();
      expect(voice!.category).toBe(s.category);
      expect(voice!.kind).toBe(s.type);
    }
  });

  it('credits every recording, with CC0 or CC BY licences only', () => {
    for (const s of SOUNDS) {
      if (s.type !== 'call' || !s.files.length) continue;
      expect(s.credits.length, s.id).toBeGreaterThan(0);
      for (const c of s.credits) {
        expect(c.licence, s.id).toMatch(/^CC(0| BY) /);
        expect(c.source, s.id).toMatch(/^https:\/\//);
      }
    }
  });

  it('default mix uses playable voices', () => {
    const playable = new Set(SOUNDS.map((s) => s.id));
    for (const c of DEFAULT_MIX.channels) expect(playable.has(c.voice), c.voice).toBe(true);
  });
});

describe('channels', () => {
  it('adds a voice once', () => {
    const a = addChannel([], 'wind-breeze');
    expect(a).toHaveLength(1);
    expect(addChannel(a, 'wind-breeze')).toBe(a);
  });

  it('ignores unknown voices', () => {
    expect(addChannel([], 'nope')).toEqual([]);
  });

  it('updates and removes by voice', () => {
    let list = addChannel(addChannel([], 'wind-breeze'), 'frogs-croak');
    list = updateChannel(list, 'frogs-croak', { level: 10, frequency: 'frequent' });
    expect(list[1]).toEqual({ voice: 'frogs-croak', level: 10, frequency: 'frequent' });
    expect(removeChannel(list, 'wind-breeze').map((c) => c.voice)).toEqual(['frogs-croak']);
  });

  it('maps frequency to engine rate, off meaning no calls', () => {
    expect(toVoiceMix({ voice: 'x', level: 40, frequency: 'off' })).toEqual({ level: 40, rate: 0 });
    expect(FREQUENCY_RATE.low).toBeLessThan(FREQUENCY_RATE.moderate);
    expect(FREQUENCY_RATE.moderate).toBeLessThan(FREQUENCY_RATE.frequent);
  });
});

describe('saved mix', () => {
  it('round-trips', () => {
    const mix = { master: 55, channels: [{ voice: 'frogs-croak', level: 20, frequency: 'low' as const }] };
    expect(parseMix(serializeMix(mix))).toEqual(mix);
  });

  it('falls back to the default for missing or broken data', () => {
    expect(parseMix(null)).toEqual(DEFAULT_MIX);
    expect(parseMix('{not json')).toEqual(DEFAULT_MIX);
  });

  it('drops unknown voices and duplicates and clamps values', () => {
    const raw = JSON.stringify({
      master: 400,
      channels: [
        { voice: 'gone', level: 50, frequency: 'low' },
        { voice: 'wind-breeze', level: -5, frequency: 'sometimes' },
        { voice: 'wind-breeze', level: 70, frequency: 'low' },
      ],
    });
    expect(parseMix(raw)).toEqual({
      master: 100,
      channels: [{ voice: 'wind-breeze', level: 0, frequency: 'moderate' }],
    });
  });

  it('does not share the default object', () => {
    const a = parseMix(null);
    a.channels.pop();
    expect(parseMix(null).channels).toHaveLength(DEFAULT_MIX.channels.length);
  });
});

describe('visualiser helpers', () => {
  it('maps silence to 0 and full scale to 1', () => {
    expect(displayLevel(0)).toBe(0);
    expect(displayLevel(1)).toBe(1);
    expect(displayLevel(0.01)).toBeGreaterThan(0);
    expect(displayLevel(0.01)).toBeLessThan(displayLevel(0.1));
  });

  it('rises faster than it falls', () => {
    expect(smooth(0, 1)).toBeGreaterThan(1 - smooth(1, 0));
  });
});
