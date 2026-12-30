import { describe, expect, it } from 'vitest';
import { creditsByAuthor, creditsFor, SOUNDS, type CallSound, type Credit } from './sounds';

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
      'birds-woodpecker-drumming', 'birds-woodpecker-call',
    ]);
    expect(birds.some((v) => v.name === 'Chirp')).toBe(false);
    expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length);
  });
});
