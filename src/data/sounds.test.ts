import { describe, expect, it } from 'vitest';
import { creditsByAuthor, creditsFor, MAKING, makingOf, makingsOf, SOUNDS, type CallSound, type Credit } from './sounds';
import { GROUPS } from './catalogue';
import material from './material.json';
import { MODES } from './modes';
import recordings from './recordings.json';

const sound = (id: string, ...credits: Credit[]) => ({ id, type: 'call', files: ['x.ogg'], credits }) as unknown as CallSound;
const credit = (author: string, source: string, licence = 'CC0 1.0'): Credit => ({ author, source, licence });

describe('credits by author', () => {
  it('gathers recordings by author, and sounds by recording', () => {
    const list = creditsByAuthor([
      sound('a', credit('Ann', 'one')),
      sound('b', credit('Bo', 'two'), credit('Ann', 'one')),
      sound('c', credit('Ann', 'three')),
    ]);
    expect(list).toEqual([
      { author: 'Ann', licence: 'CC0 1.0', works: [{ source: 'one', sounds: ['a', 'b'] }, { source: 'three', sounds: ['c'] }] },
      { author: 'Bo', licence: 'CC0 1.0', works: [{ source: 'two', sounds: ['b'] }] },
    ]);
  });

  it('never puts a recording under the wrong licence', () => {
    const list = creditsByAuthor([sound('a', credit('Ann', 'one')), sound('b', credit('Ann', 'two', 'CC BY 4.0'))]);
    expect(list.map((c) => [c.licence, c.works[0].source])).toEqual([['CC0 1.0', 'one'], ['CC BY 4.0', 'two']]);
  });

  it('leaves no recording out', () => {
    const shown = creditsByAuthor(SOUNDS).flatMap((a) => a.works.flatMap((w) => w.sounds.map((s) => [s, a.author, a.licence, w.source].join())));
    const all = SOUNDS.flatMap((s) => creditsFor(s).map((c) => [s.id, c.author, c.licence, c.source].join()));
    expect(shown.sort()).toEqual(all.sort());
  });
});

describe('voice IDs', () => {
  it('stay the same when a voice is renamed, so saved mixes and sessions find them', async () => {
    const { VOICES } = await import('./catalogue');
    const birds = VOICES.filter((v) => v.category === 'birds');
    expect(birds.map((v) => v.id)).toEqual([
      'birds-blackbird-song', 'birds-blackbird-chirp',
      'birds-robin-song', 'birds-robin-chirp',
      'birds-great-tit-song', 'birds-great-tit-chirp',
      'birds-chaffinch-song', 'birds-chaffinch-chirp',
      'birds-wren-song', 'birds-wren-chirp',
      'birds-mistle-thrush-song', 'birds-song-thrush-song', 'birds-black-redstart-song', 'birds-chiffchaff-song',
      'birds-marsh-warbler-song', 'birds-cuckoo-call', 'birds-chough-call', 'birds-curlew-call',
      'birds-barn-owl-call', 'birds-tawny-owl-call',
      'birds-woodpecker-drumming', 'birds-woodpecker-call',
      'birds-white-browed-robin-chat-song', 'birds-red-chested-cuckoo-call', 'birds-black-headed-gonolek-song',
    ]);
    expect(birds.some((v) => v.name === 'Chirp')).toBe(false);
    expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length);
  });
});

describe('how sounds are made', () => {
  it('tells recordings, arranged pieces and synthesised sounds apart', () => {
    expect(MAKING.get('birds-robin-song')).toBe('recorded');
    expect(MAKING.get('trees-creaking-wood')).toBe('arranged');
    expect(MAKING.get('water-rain-light-rain')).toBe('arranged');
    expect(MAKING.get('water-rain-dripping')).toBe('arranged');
    expect(MAKING.get('wind-breeze')).toBe('synthesised');
    expect(MAKING.get('birds-great-tit-chirp')).toBe('synthesised');
  });

  it('credits a recording for every sound that uses one, and none for synthesised ones', () => {
    for (const s of SOUNDS) expect(creditsFor(s).length > 0, s.id).toBe(makingOf(s) !== 'synthesised');
  });

  it('lists each way once, in a fixed order', () => {
    expect(makingsOf(['wind-breeze', 'birds-robin-song', 'water-rain-dripping', 'birds-wren-song'])).toEqual(['recorded', 'arranged', 'synthesised']);
    expect(makingsOf(['nothing'])).toEqual([]);
  });
});

describe('bird origins', () => {
  it('gives every bird a place, and nothing else one', () => {
    for (const g of GROUPS) expect(g.origin !== undefined, g.id).toBe(g.category === 'birds');
  });

  it('keeps the birds of each mode from one place', () => {
    for (const mode of MODES) {
      const origins = new Set(mode.groups.map((m) => GROUPS.find((g) => g.id === m.group)?.origin).filter(Boolean));
      expect(origins.size, mode.id).toBeLessThanOrEqual(1);
    }
  });
});

describe('mode names', () => {
  it('are short enough for the spine of a cassette, or have a shorter form that is', () => {
    for (const mode of MODES) expect((mode.short ?? mode.name).length, mode.id).toBeLessThanOrEqual(12);
  });
});

describe('recordings', () => {
  it('name the recording and credit the author of every clip when a voice takes several', () => {
    const several = SOUNDS.flatMap((s) => (s.type === 'call' && s.origin?.files ? [{ ...s, from: s.origin.files }] : []));
    expect(several.map((s) => s.id)).toContain('wind-storm-close-thunder');
    for (const s of several) {
      expect(s.from.length, s.id).toBe(s.files.length);
      expect(s.origin!.starts.length, s.id).toBe(s.files.length);
      expect(s.credits.length, s.id).toBe(new Set(s.from).size);
      // Each voice of a bird is one bird in one place.
      expect(s.category, s.id).not.toBe('birds');
    }
  });

  it('are all CC0, CC BY or public domain', () => {
    const allowed = /^(CC0 1\.0|CC BY [34]\.0|Public domain)$/;
    const all = [...Object.values(recordings), ...Object.values(material)].flatMap((r) => (r as { credits: Credit[] }).credits);
    expect(all.length).toBeGreaterThan(0);
    for (const c of all) expect(c.licence, c.source).toMatch(allowed);
  });
});
