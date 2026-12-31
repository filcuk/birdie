import { describe, expect, it } from 'vitest';
import {
  bandAt,
  displayLevel,
  freeSlot,
  METER_MIN_DB,
  METER_ZONES,
  meterHeight,
  meterStep,
  SHADES,
  shade,
  SILENT_METER,
  smooth,
  NEW_SWING,
  swingStep,
} from '../components/visualiser';
import { softPeak } from '../audio/curves';
import { GROUPS, GROUPS_BY_ID, VOICES, VOICES_BY_ID } from '../data/catalogue';
import { SOUNDS } from '../data/sounds';
import { BANGS, LINKS } from '../data/links';
import { MODES } from '../data/modes';
import {
  categoryKeys,
  soloParts,
  sortGroups,
  groupKeys,
  toggleGroupSolo,
  isBlank,
  newMix,
  loadGroups,
  toggleCategorySolo,
  addGroup,
  canAdd,
  applyMode,
  applySaved,
  autoPauseAction,
  cleanName,
  deleteSaved,
  edited,
  editedSaved,
  describeSaved,
  parseSaved,
  importSaved,
  mixCategories,
  mixFile,
  mixFileName,
  parseMixFile,
  currentVoice,
  RENAMED_VOICES,
  renameSaved,
  saveMix,
  modeGroups,
  restoreCustom,
  DEFAULT_MIX,
  defaultChannels,
  engineVoices,
  FREQUENCY_RATE,
  groupLabels,
  groupOfKey,
  parseMix,
  removeGroup,
  serializeMix,
  setChannel,
  setFollow,
  setMuted,
  arrangeGroups,
  keepSolo,
  toggleSolo,
  findLeader,
  groupLeaders,
  setGroupLevel,
  type Frequency,
  type GroupState,
  type MixState,
} from './mix';

const playable = new Set(SOUNDS.map((s) => s.id));
const canPlay = (id: string) => playable.has(id);

describe('catalogue', () => {
  it('has unique group and voice IDs', () => {
    expect(new Set(GROUPS.map((g) => g.id)).size).toBe(GROUPS.length);
    expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length);
  });

  it('keeps every voice in its group category', () => {
    for (const v of VOICES) expect(GROUPS_BY_ID.get(v.group)!.category).toBe(v.category);
  });

  it('only defines engine sounds for catalogued voices of the same category and kind', () => {
    for (const s of SOUNDS) {
      const voice = VOICES_BY_ID.get(s.id);
      expect(voice, s.id).toBeDefined();
      expect(voice!.category).toBe(s.category);
      expect(voice!.kind).toBe(s.type);
    }
  });

  it('credits every recording, with CC0, CC BY or public domain licences only', () => {
    for (const s of SOUNDS) {
      if (s.type !== 'call' || !s.files.length) continue;
      expect(s.credits.length, s.id).toBeGreaterThan(0);
      for (const c of s.credits) {
        expect(c.licence, s.id).toMatch(/^(CC(0| BY) |Public domain$)/);
        expect(c.source, s.id).toMatch(/^https:\/\//);
      }
    }
  });

  it('default mix uses known groups and playable voices', () => {
    for (const g of DEFAULT_MIX.groups) {
      expect(GROUPS_BY_ID.has(g.group), g.group).toBe(true);
      for (const voice of Object.keys(g.channels)) expect(canPlay(voice), voice).toBe(true);
    }
  });
});

describe('groups', () => {
  it('adds copies of the same group with distinct IDs and positions in range', () => {
    let groups: GroupState[] = [];
    groups = addGroup(groups, 'birds-robin', canPlay, () => 0);
    groups = addGroup(groups, 'birds-robin', canPlay, () => 1);
    expect(groups.map((g) => g.id)).toEqual(['birds-robin#1', 'birds-robin#2']);
    expect(groups[0].position).toBe(-0.7);
    expect(groups[1].position).toBe(0.7);
  });

  it('does not reuse an ID after a copy is removed', () => {
    let groups = addGroup(addGroup([], 'wind', canPlay), 'wind', canPlay);
    groups = removeGroup(groups, 'wind#1');
    groups = addGroup(groups, 'wind', canPlay);
    expect(groups.map((g) => g.id)).toEqual(['wind#2', 'wind#3']);
  });

  it('ignores unknown groups', () => {
    expect(addGroup([], 'nope', canPlay)).toEqual([]);
  });

  it('does not add a group with nothing playable yet', () => {
    // Its own list, so the test holds whichever voices get a sound later.
    const robinOnly = (id: string) => id.startsWith('birds-robin');
    expect(canAdd('trees', robinOnly)).toBe(false);
    expect(canAdd('birds-robin', robinOnly)).toBe(true);
    expect(addGroup([], 'trees', robinOnly)).toEqual([]);
  });

  it('starts new groups with their first playable voice on', () => {
    expect(defaultChannels(GROUPS_BY_ID.get('birds-robin')!, canPlay)).toEqual({ 'birds-robin-song': 'moderate' });
    expect(defaultChannels(GROUPS_BY_ID.get('wind')!, canPlay)).toEqual({ 'wind-breeze': 'moderate' });
  });

  it('moves a group up or down, keeping the names of copies', () => {
    const groups = addGroup(addGroup(addGroup([], 'birds-robin', canPlay), 'wind', canPlay), 'birds-robin', canPlay);
    const ids = (list: GroupState[]) => list.map((g) => g.id);
    const up = arrangeGroups(groups, [['birds-robin#2', 'birds-robin#1', 'wind#1']]);
    expect(ids(up)).toEqual(['birds-robin#2', 'birds-robin#1', 'wind#1']);
    expect(groupLabels(up).get('birds-robin#2')).toBe('Robin 2');
    // One column says nothing about where cards go on a wider screen.
    expect(up.some((g) => g.columns)).toBe(false);
  });

  it('keeps cards in the columns they were put in, through storage and on a narrower screen', () => {
    const groups = addGroup(addGroup(addGroup([], 'birds-robin', canPlay), 'wind', canPlay), 'birds-robin', canPlay);
    const put = arrangeGroups(groups, [['wind#1'], [], ['birds-robin#2', 'birds-robin#1']]);
    const where = (list: GroupState[]) => list.map((g) => [g.id, g.column, g.columns]);
    const expected = [['wind#1', 1, 3], ['birds-robin#2', 3, 3], ['birds-robin#1', 3, 3]];
    expect(where(put)).toEqual(expected);
    expect(where(parseMix(JSON.stringify({ groups: put })).groups)).toEqual(expected);
    expect(where(parseMixFile(mixFile('Mine', put))!.groups)).toEqual(expected);
    expect(where(arrangeGroups(put, [['birds-robin#1', 'wind#1', 'birds-robin#2']]))).toEqual([expected[2], expected[0], expected[1]]);
    // Nonsense in a file is dropped, and a group left out of the columns is kept.
    expect(parseMix(JSON.stringify({ groups: [{ ...put[0], column: 4 }] })).groups[0].columns).toBeUndefined();
    expect(arrangeGroups(groups, [['wind#1'], []])).toHaveLength(3);
  });

  it('labels copies Robin, Robin 2, …', () => {
    const groups = addGroup(addGroup(addGroup([], 'birds-robin', canPlay), 'wind', canPlay), 'birds-robin', canPlay);
    expect([...groupLabels(groups).values()]).toEqual(['Robin', 'Wind', 'Robin 2']);
  });

  it('never places a group at -0, which would not survive being stored', () => {
    expect(addGroup([], 'wind', canPlay, () => 0.4995)[0].position).toBe(0);
  });
});

describe('engine voices', () => {
  const robin = (): GroupState[] => addGroup([], 'birds-robin', canPlay, () => 0.5);

  it('gives each copy and switched-on channel its own key, with the group level and position', () => {
    let groups = addGroup(robin(), 'birds-robin', canPlay, () => 0.5);
    groups = setChannel(groups, 'birds-robin#2', 'birds-robin-chirp', 'frequent');
    groups = setGroupLevel(groups, 'birds-robin#2', 20);
    const voices = engineVoices(groups);
    expect(voices.map((v) => v.key)).toEqual([
      'birds-robin#1/birds-robin-song',
      'birds-robin#2/birds-robin-song',
      'birds-robin#2/birds-robin-chirp',
    ]);
    expect(voices[2]).toEqual({
      key: 'birds-robin#2/birds-robin-chirp',
      sound: 'birds-robin-chirp',
      mix: { level: 20, rate: FREQUENCY_RATE.frequent, position: 0 },
    });
    expect(groupOfKey(voices[2].key)).toBe('birds-robin#2');
  });

  it('leaves out channels that are off', () => {
    const groups = setChannel(robin(), 'birds-robin#1', 'birds-robin-song', 'off');
    expect(engineVoices(groups)).toEqual([]);
  });
});

describe('mix categories', () => {
  const of = (...groups: string[]) => groups.map((group) => ({ group }));

  it('lists the categories in catalogue order, with their share of the groups', () => {
    expect(mixCategories(of('birds-robin', 'wind', 'birds-blackbird', 'birds-wren'))).toEqual([
      { category: 'wind', share: 0.25 },
      { category: 'birds', share: 0.75 },
    ]);
  });

  it('keeps only the largest categories', () => {
    const groups = of('wind', 'trees', 'water-running', 'birds-robin', 'birds-wren');
    expect(mixCategories(groups, 2).map((c) => c.category)).toEqual(['wind', 'birds']);
    expect(mixCategories([])).toEqual([]);
  });

  it('weighs groups by their volume', () => {
    const groups = [
      { group: 'wind', level: 20 },
      { group: 'insects', level: 60 },
      { group: 'birds-robin', level: 0 },
    ];
    expect(mixCategories(groups)).toEqual([
      { category: 'wind', share: 0.25 },
      { category: 'insects', share: 0.75 },
    ]);
    expect(mixCategories([{ group: 'wind', level: 0 }])).toEqual([{ category: 'wind', share: 1 }]);
  });
});

describe('sorting', () => {
  it('follows the Add a sound list, copies by number', () => {
    const add = (list: GroupState[], id: string) => addGroup(list, id, canPlay);
    const added = ['birds-robin', 'water-running', 'birds-robin', 'birds-blackbird', 'wind'].reduce(add, []);
    const mixed = arrangeGroups(added, [['birds-robin#2', 'birds-robin#1'], ['water-running#1', 'birds-blackbird#1', 'wind#1']]);
    const sorted = sortGroups(mixed);
    expect(sorted.map((g) => g.id)).toEqual(['wind#1', 'water-running#1', 'birds-blackbird#1', 'birds-robin#1', 'birds-robin#2']);
    expect(sorted.some((g) => 'column' in g || 'columns' in g)).toBe(false);
    expect(sortGroups(sorted)).toBe(sorted);
    // In order, but put in columns by hand: sorting lets go of that.
    expect(sortGroups(arrangeGroups(sorted, [[], sorted.map((g) => g.id)]))).toEqual(sorted);
  });
});

describe('mute', () => {
  const muted = () => setMuted(addGroup([], 'wind', canPlay), 'wind#1', true);

  it('marks the voices of a group as muted, keeping their level and calls', () => {
    const robin = setMuted(addGroup([], 'birds-robin', canPlay), 'birds-robin#1', true);
    expect(robin[0].level).toBe(60);
    expect(engineVoices(robin).map((v) => v.mix)).toMatchObject([{ level: 60, rate: 65, muted: true }]);
    expect(engineVoices(setMuted(robin, 'birds-robin#1', false))[0].mix).not.toHaveProperty('muted');
  });

  it('keeps leading the sounds that follow it', () => {
    const groups = addGroup(setChannel(muted(), 'wind#1', 'wind-gusts', 'moderate'), 'trees', canPlay);
    expect(engineVoices(groups).at(-1)!.mix.follow?.key).toBe('wind#1/wind-gusts');
  });

  it('ends when the volume is moved', () => {
    expect(setGroupLevel(muted(), 'wind#1', 30)[0]).toMatchObject({ level: 30, muted: undefined });
  });

  it('is stored with the current mix but left out of saved mixes', () => {
    const mix: MixState = { ...DEFAULT_MIX, mode: null, groups: muted(), muted: true };
    expect(parseMix(serializeMix(mix))).toEqual(mix);
    expect(saveMix(mix, [], 'Quiet').list[0].groups[0]).not.toHaveProperty('muted');
  });
});

describe('isolating voices', () => {
  const groups = () => addGroup(addGroup([], 'birds-robin', canPlay), 'wind', canPlay);
  const song = 'birds-robin#1/birds-robin-song';
  const breeze = 'wind#1/wind-breeze';
  const heard = (list: GroupState[], solo: string[]) =>
    engineVoices(list, solo).filter((v) => !v.mix.muted).map((v) => v.key);

  it('plays only the picked voices, and everything again when none are left', () => {
    let solo = toggleSolo([], song);
    expect(heard(groups(), solo)).toEqual([song]);
    expect(engineVoices(groups(), [breeze])[0].mix).toMatchObject({ level: 60, rate: 65, muted: true });
    solo = toggleSolo(solo, breeze);
    expect(heard(groups(), solo)).toEqual([song, breeze]);
    solo = toggleSolo(toggleSolo(solo, song), breeze);
    expect(solo).toEqual([]);
    expect(heard(groups(), solo)).toEqual([song, breeze]);
  });

  it('is heard even in a muted group', () => {
    const muted = setMuted(groups(), 'wind#1', true);
    expect(heard(muted, [])).toEqual([song]);
    expect(heard(muted, [breeze])).toEqual([breeze]);
  });

  it('picks a whole category at once, and lets it go again', () => {
    const list = addGroup(groups(), 'birds-blackbird', canPlay);
    const birds = categoryKeys(list, 'birds');
    expect(birds).toContain(song);
    expect(birds).not.toContain(breeze);
    expect(birds.every((k) => k.startsWith('birds-'))).toBe(true);
    const solo = toggleCategorySolo([breeze], list, 'birds');
    expect(heard(list, solo).sort()).toEqual([breeze, ...birds].sort());
    expect(toggleCategorySolo(solo, list, 'birds')).toEqual([breeze]);
    // Only some birds picked: the press adds the rest.
    expect(toggleCategorySolo([song], list, 'birds').sort()).toEqual([...birds].sort());
    expect(toggleCategorySolo([], list, 'frogs')).toEqual([]);
    expect(soloParts(list, solo)).toEqual({ categories: ['birds', 'wind'], groups: [], keys: [] });
    expect(soloParts(list, [song])).toEqual({ categories: [], groups: [], keys: [song] });
  });

  it('picks a whole group copy at once, named by the group', () => {
    const chirp = 'birds-robin#1/birds-robin-chirp';
    const list = setChannel(groups(), 'birds-robin#1', 'birds-robin-chirp', 'low');
    expect(groupKeys(list, 'birds-robin#1')).toEqual([song, chirp]);
    const solo = toggleGroupSolo([], list, 'birds-robin#1');
    expect(heard(list, solo)).toEqual([song, chirp]);
    expect(toggleGroupSolo(solo, list, 'birds-robin#1')).toEqual([]);
    expect(toggleGroupSolo([], list, 'nope#1')).toEqual([]);
    // With a blackbird in the mix the robin is not all of Birds, so it is named as a group.
    const more = addGroup(list, 'birds-blackbird', canPlay);
    expect(soloParts(more, solo)).toEqual({ categories: [], groups: ['birds-robin#1'], keys: [] });
  });

  it('ends for voices that are switched off or removed', () => {
    expect(keepSolo([song, breeze], groups())).toEqual([song, breeze]);
    expect(keepSolo([song, breeze], setChannel(groups(), 'wind#1', 'wind-breeze', 'off'))).toEqual([song]);
    expect(keepSolo([song, breeze], removeGroup(groups(), 'birds-robin#1'))).toEqual([breeze]);
  });
});

describe('links', () => {
  const trees = (): GroupState[] => addGroup([], 'trees', canPlay, () => 0.5);
  const unlinked = () => setFollow(withGusts(), 'trees#1', false);
  const withGusts = () => setChannel(addGroup(trees(), 'wind', canPlay), 'wind#1', 'wind-gusts', 'moderate');
  const leaves = (groups: GroupState[]) => engineVoices(groups).find((v) => v.sound === 'trees-rustling-leaves')!;

  it('only link playable voices to playable beds, or walkers and bangs that startle, that follow nothing themselves', () => {
    for (const [follower, link] of Object.entries(LINKS)) {
      expect(canPlay(follower), follower).toBe(true);
      for (const leader of link.leaders) {
        expect(canPlay(leader), leader).toBe(true);
        expect(VOICES_BY_ID.get(leader)!.kind).toBe(link.startle && !BANGS[leader] ? 'call' : 'bed');
        // The driving rain only follows gusts, and the owls only mind that it rains.
        if (link.keep === undefined) expect(LINKS[leader]).toBeUndefined();
      }
    }
  });

  it('follow the leader by default, unless switched off or the leader is off', () => {
    expect(leaves(trees()).mix.follow).toBeUndefined();
    expect(leaves(withGusts()).mix.follow).toMatchObject({ key: 'wind#1/wind-gusts' });
    expect(leaves(setChannel(withGusts(), 'wind#1', 'wind-gusts', 'off')).mix.follow).toBeUndefined();
    expect(leaves(unlinked()).mix.follow).toBeUndefined();
    const again = setFollow(unlinked(), 'trees#1', true);
    expect(leaves(again).mix.follow).toBeDefined();
  });

  it('prefer a leader in the same group copy', () => {
    let groups = addGroup(addGroup([], 'water-rain', canPlay), 'water-rain', canPlay);
    expect(findLeader(groups, 'water-rain#2', 'water-rain-dripping')?.key).toBe('water-rain#2/water-rain-light-rain');
    groups = setChannel(groups, 'water-rain#2', 'water-rain-light-rain', 'off');
    expect(findLeader(groups, 'water-rain#2', 'water-rain-dripping')?.key).toBe('water-rain#1/water-rain-light-rain');
  });

  it('always follow a leader in the same group, which gets no switch', () => {
    const rain = setChannel(addGroup([], 'water-rain', canPlay), 'water-rain#1', 'water-rain-dripping', 'low');
    const dripping = (groups: GroupState[]) => engineVoices(groups).find((v) => v.sound === 'water-rain-dripping')!;
    expect(groupLeaders(rain, rain[0])).toEqual([]);
    const off = setFollow(rain, 'water-rain#1', false);
    expect(dripping(off).mix.follow).toMatchObject({ key: 'water-rain#1/water-rain-light-rain' });
    // Following rain in another group can still be switched off.
    let two = setChannel(addGroup(off, 'water-rain', canPlay), 'water-rain#1', 'water-rain-light-rain', 'off');
    expect(groupLeaders(two, two[0])).toEqual([{ key: 'water-rain#2/water-rain-light-rain', voice: 'water-rain-light-rain' }]);
    expect(dripping(two).mix.follow).toBeUndefined();
    two = setFollow(two, 'water-rain#1', true);
    expect(dripping(two).mix.follow).toMatchObject({ key: 'water-rain#2/water-rain-light-rain' });
  });

  it('list each leader once, for switched-on voices only', () => {
    let groups = setChannel(withGusts(), 'trees#1', 'trees-creaking-wood', 'low');
    expect(groupLeaders(groups, groups[0])).toEqual([{ key: 'wind#1/wind-gusts', voice: 'wind-gusts' }]);
    groups = setChannel(groups, 'trees#1', 'trees-creaking-wood', 'off');
    groups = setChannel(groups, 'trees#1', 'trees-rustling-leaves', 'off');
    expect(groupLeaders(groups, groups[0])).toEqual([]);
  });

  it('startle with an event that the bed really has', () => {
    for (const [voice, event] of Object.entries(BANGS)) {
      const bed = SOUNDS.find((s) => s.id === voice);
      expect(bed?.type === 'bed' && bed.accents).toContain(event);
    }
  });

  it("startle birds by the campfire's bang, and by walkers as well", () => {
    let groups = setChannel(addGroup(addGroup([], 'birds-robin', canPlay), 'human-camping', canPlay), 'human-camping#1', 'human-camping-campfire', 'moderate');
    const bang = { key: 'human-camping#1/human-camping-campfire', sound: 'human-camping-fire-bang', sudden: true };
    const by = () => engineVoices(groups).find((v) => v.sound === 'birds-robin-song')!.mix.follow?.startle?.by;
    expect(by()).toEqual([bang]);
    groups = setChannel(addGroup(groups, 'human-walking', canPlay), 'human-walking#1', 'human-walking-gravel', 'low');
    expect(by()).toEqual([bang, { key: 'human-walking#1/human-walking-gravel', sound: 'human-walking-gravel' }]);
  });

  it('startle a bird by every walker, unless its Follow is off', () => {
    let groups = setChannel(addGroup(addGroup([], 'birds-robin', canPlay), 'human-walking', canPlay), 'human-walking#1', 'human-walking-gravel', 'low');
    groups = setChannel(setChannel(groups, 'human-walking#1', 'human-walking-snapping-sticks', 'low'), 'birds-robin#1', 'birds-robin-chirp', 'low');
    const follow = (sound: string, g = groups) => engineVoices(g).find((v) => v.sound === sound)!.mix.follow;
    const keys = ['human-walking#1/human-walking-gravel', 'human-walking#1/human-walking-snapping-sticks'];
    const by = keys.map((key) => ({ key, sound: key.split('/')[1] }));
    expect(follow('birds-robin-song')?.startle).toEqual({ by, alarm: false });
    expect(follow('birds-robin-chirp')?.startle).toEqual({ by, alarm: true });
    expect(groupLeaders(groups, groups[0]).map((l) => l.key)).toEqual(keys);
    expect(follow('birds-robin-song', setFollow(groups, 'birds-robin#1', false))).toBeUndefined();
  });

  it('hush the tawny owl in the rain', () => {
    const groups = addGroup(addGroup([], 'birds-tawny-owl', canPlay), 'water-rain', canPlay);
    expect(engineVoices(groups).find((v) => v.sound === 'birds-tawny-owl-call')!.mix.follow?.keep).toBeLessThan(0.2);
  });

  it('are stored with the mix, dropping malformed settings', () => {
    const mix: MixState = { ...DEFAULT_MIX, mode: null, groups: unlinked() };
    expect(parseMix(serializeMix(mix)).groups).toEqual(mix.groups);
    const bad = [{ ...trees()[0], follow: { 'trees-rustling-leaves': true } }];
    expect(parseMix(JSON.stringify({ groups: bad })).groups[0].follow).toBeUndefined();
  });

  it('are copied into saved mixes', () => {
    const mix: MixState = { ...DEFAULT_MIX, mode: null, groups: unlinked() };
    const { list } = saveMix(mix, [], 'Windy');
    expect(list[0].groups).toEqual(mix.groups);
    expect(list[0].groups[0].follow).toBe(false);
  });
});

describe('modes', () => {
  it('only use known groups, their own voices, and playable ones', () => {
    for (const mode of MODES) {
      for (const g of mode.groups) {
        const catalogue = GROUPS_BY_ID.get(g.group);
        expect(catalogue, `${mode.id}: ${g.group}`).toBeDefined();
        for (const voice of Object.keys(g.channels)) {
          expect(catalogue!.voices.some((v) => v.id === voice), voice).toBe(true);
          expect(canPlay(voice), voice).toBe(true);
        }
      }
    }
  });

  it('leave thunder to the user, as it may unsettle cats', () => {
    for (const mode of MODES) expect(mode.groups.flatMap((g) => Object.keys(g.channels)).filter((v) => v.includes('thunder')), mode.id).toEqual([]);
  });

  it('number repeated groups', () => {
    const pond = MODES.find((m) => m.id === 'pond')!;
    expect(modeGroups(pond).filter((g) => g.group === 'frogs').map((g) => g.id)).toEqual(['frogs#1', 'frogs#2']);
  });

  it('start the app in Forest', () => {
    expect(DEFAULT_MIX.mode).toBe('forest');
  });

  it('keep a replaced custom mix and bring it back', () => {
    const custom = addGroup([], 'birds-robin', canPlay);
    const mine = edited(DEFAULT_MIX, custom);
    expect(mine.mode).toBe(null);
    const pond = applyMode(mine, 'pond');
    expect(pond.mode).toBe('pond');
    expect(pond.custom).toEqual({ groups: custom, base: null });
    // Switching between modes keeps the same custom mix.
    const forest = applyMode(pond, 'forest');
    expect(forest.custom).toEqual({ groups: custom, base: null });
    const back = restoreCustom(forest);
    expect(back).toMatchObject({ groups: custom, mode: null, custom: null });
  });

  it('drop the stashed custom mix once the mode is edited', () => {
    const pond = applyMode(edited(DEFAULT_MIX, []), 'pond');
    const changed = edited(pond, removeGroup(pond.groups, 'frogs#2'));
    expect(changed).toMatchObject({ mode: null, custom: null });
  });

  it('start a blank mix, keeping the unsaved one for later', () => {
    const mine = edited(DEFAULT_MIX, addGroup([], 'birds-robin', canPlay));
    const blank = newMix(mine);
    expect(isBlank(blank)).toBe(true);
    expect(blank.custom).toEqual({ groups: mine.groups, base: null });
    // Pressing New again, or leaving the blank mix, keeps the unsaved mix rather than an empty one.
    expect(newMix(blank)).toBe(blank);
    expect(applyMode(blank, 'pond').custom).toEqual(blank.custom);
    expect(isBlank(applyMode(blank, 'pond'))).toBe(false);
  });

  it('load groups from a file as an unsaved mix, keeping the one it replaces', () => {
    const mine = edited(DEFAULT_MIX, addGroup([], 'wind', canPlay));
    const robin = addGroup([], 'birds-robin', canPlay);
    const loaded = loadGroups(mine, robin);
    expect(loaded).toMatchObject({ groups: robin, mode: null, savedId: null, base: null });
    expect(loaded.custom).toEqual({ groups: mine.groups, base: null });
  });

  it('ignore unknown modes', () => {
    expect(applyMode(DEFAULT_MIX, 'nope')).toBe(DEFAULT_MIX);
  });
});

describe('saved mixes', () => {
  const robin = () => addGroup([], 'birds-robin', canPlay, () => 0.5);
  const mine = () => edited(DEFAULT_MIX, robin());

  it('save the current mix under a name and switch to it', () => {
    const { mix, list } = saveMix(mine(), [], '  Quiet   morning ');
    expect(list).toEqual([{ id: 'mix-1', name: 'Quiet morning', groups: robin() }]);
    expect(mix).toMatchObject({ mode: null, savedId: 'mix-1', base: null });
    expect(saveMix(mix, list, 'Again').list.map((m) => m.id)).toEqual(['mix-1', 'mix-2']);
  });

  it('save edits to a saved mix straight away, in a copy of their own', () => {
    const { mix, list } = saveMix(mine(), [], 'A');
    const groups = setGroupLevel(mix.groups, 'birds-robin#1', 5);
    const changed = editedSaved(mix, list, groups);
    expect(changed.mix).toMatchObject({ savedId: 'mix-1', base: null });
    expect(changed.list[0].groups[0].level).toBe(5);
    expect(changed.list[0].groups).not.toBe(groups);
    expect(list[0].groups[0].level).toBe(60);
  });

  it('leave the list alone when an unsaved mix or a mode is edited', () => {
    const { list } = saveMix(mine(), [], 'A');
    const changed = editedSaved(DEFAULT_MIX, list, []);
    expect(changed.list).toBe(list);
    expect(changed.mix).toMatchObject({ mode: null, savedId: null });
  });

  it('keep a description, cleaned, and drop an empty one', () => {
    const { list } = saveMix(mine(), [], 'A', '  For   rainy\n mornings ');
    expect(list[0].description).toBe('For rainy mornings');
    expect(describeSaved(list, 'mix-1', '   ')[0]).not.toHaveProperty('description');
    expect(describeSaved(list, 'mix-1', 'x'.repeat(300))[0].description).toHaveLength(160);
    expect(parseSaved(JSON.stringify(list))).toEqual(list);
    expect(parseMixFile(mixFile('A', robin(), 'Calm'))?.description).toBe('Calm');
  });

  it('remember the last unsaved mix while a saved mix or mode plays', () => {
    const { list } = saveMix(mine(), [], 'A');
    const draft = edited(DEFAULT_MIX, robin());
    const away = applySaved(applyMode(applySaved(draft, list[0]), 'pond'), list[0]);
    expect(away.custom).toEqual({ groups: robin(), base: null });
    expect(restoreCustom(away)).toMatchObject({ groups: robin(), savedId: null, mode: null, custom: null });
    // An empty mix is not worth keeping.
    expect(applyMode(edited(DEFAULT_MIX, []), 'pond').custom).toBe(null);
  });

  it('rename, and clean names', () => {
    const { list } = saveMix(mine(), [], 'A');
    expect(renameSaved(list, 'mix-1', 'B')[0].name).toBe('B');
    expect(cleanName('')).toBe('My mix');
    expect(cleanName('x'.repeat(60))).toHaveLength(40);
  });

  it('delete a playing saved mix, keeping its sounds as the unsaved mix', () => {
    const saved = saveMix(mine(), [], 'A');
    const withDraft: MixState = { ...saved.mix, custom: { groups: [], base: 'mix-1' } };
    const { mix, list } = deleteSaved(withDraft, saved.list, 'mix-1');
    expect(list).toEqual([]);
    expect(mix).toMatchObject({ groups: robin(), savedId: null, base: null, custom: null });
  });

  it('delete another saved mix, unlinking drafts made from it', () => {
    const saved = saveMix(mine(), [], 'A');
    const draft = edited(saved.mix, []);
    expect(deleteSaved(draft, saved.list, 'mix-1').mix).toMatchObject({ base: null, groups: [] });
  });
});

describe('auto-pause', () => {
  it('pauses when nothing playable is left while playing or loading', () => {
    expect(autoPauseAction(false, 'playing', false)).toBe('pause');
    expect(autoPauseAction(false, 'loading', false)).toBe('pause');
  });

  it('resumes only after an auto-pause', () => {
    expect(autoPauseAction(true, 'paused', true)).toBe('resume');
    expect(autoPauseAction(true, 'paused', false)).toBe(null);
  });

  it('does nothing when stopped or already in the right state', () => {
    expect(autoPauseAction(false, 'stopped', false)).toBe(null);
    expect(autoPauseAction(false, 'paused', true)).toBe(null);
    expect(autoPauseAction(true, 'playing', false)).toBe(null);
  });
});

describe('saved mix', () => {
  it('round-trips', () => {
    const saved = [{ id: 'mix-1', name: 'Evening', groups: robinMix() }];
    const mix: MixState = {
      master: 55,
      groups: robinMix(),
      mode: null,
      savedId: null,
      base: 'mix-1',
      custom: { groups: robinMix(), base: 'mix-1' },
    };
    expect(parseMix(serializeMix(mix), saved)).toEqual(mix);
    expect(parseSaved(JSON.stringify(saved))).toEqual(saved);
  });

  it('reads the older put-aside format and drops links to deleted saved mixes', () => {
    const raw = JSON.stringify({ master: 50, groups: robinMix(), mode: null, savedId: 'mix-9', custom: robinMix() });
    expect(parseMix(raw)).toMatchObject({ savedId: null, base: null, custom: { groups: robinMix(), base: null } });
  });

  it('drops malformed saved mixes', () => {
    expect(parseSaved('{oops')).toEqual([]);
    expect(parseSaved(JSON.stringify([{ name: 'no id' }, { id: 'a', name: '  ', groups: 3 }, { id: 'a' }]))).toEqual([
      { id: 'a', name: 'My mix', groups: [] },
    ]);
  });

  it('writes a mix to a file and reads it back', () => {
    const groups = [{ ...robinMix()[0], muted: true }];
    const read = parseMixFile(mixFile('  Evening  ', groups));
    expect(read).toEqual({ name: 'Evening', groups: robinMix() });
  });

  it('drops groups with nothing playable from an imported mix', () => {
    const robinOnly = (id: string) => id.startsWith('birds-robin');
    const trees = { id: 'trees#1', group: 'trees', level: 50, position: 0, channels: {} };
    const text = mixFile('Evening', [...robinMix(), trees]);
    expect(parseMixFile(text, robinOnly)?.groups).toEqual(robinMix());
    expect(parseMixFile(mixFile('Trees', [trees]), robinOnly)).toBeNull();
  });

  it('leads both older IDs of the bells and the train to Countryside', () => {
    for (const voice of ['church-bells', 'train-passing']) {
      expect(VOICES_BY_ID.has(`human-countryside-${voice}`)).toBe(true);
      for (const old of ['human', 'human-city']) expect(currentVoice(`${old}-${voice}`)).toBe(`human-countryside-${voice}`);
    }
  });

  it('still loads a mix with a voice that was taken out of the catalogue', () => {
    const trees = (channels: Record<string, Frequency>): GroupState => ({ id: 'trees#1', group: 'trees', level: 50, position: 0, channels });
    const text = mixFile('Autumn', [trees({ 'trees-rustling-leaves': 'moderate', 'trees-falling-leaves': 'low' })]);
    expect(parseMixFile(text, canPlay)?.groups).toEqual([trees({ 'trees-rustling-leaves': 'moderate' })]);
  });

  it('turns away files that are not Birdie mixes', () => {
    expect(parseMixFile('{oops')).toBeNull();
    expect(parseMixFile(JSON.stringify({ groups: robinMix() }))).toBeNull();
    expect(parseMixFile(JSON.stringify({ app: 'birdie', kind: 'mix', groups: [{ id: 'x', group: 'nope' }] }))).toBeNull();
  });

  it('adds an imported mix as a new saved mix and selects it', () => {
    const list = [{ id: 'mix-1', name: 'Evening', groups: robinMix() }];
    const before: MixState = { master: 50, groups: robinMix(), mode: null, savedId: null, base: null, custom: null };
    const { mix, list: out } = importSaved(before, list, 'Evening', robinMix());
    expect(out.map((m) => m.id)).toEqual(['mix-1', 'mix-2']);
    expect(mix.savedId).toBe('mix-2');
    // The unsaved mix it replaces is kept, as when choosing a saved mix.
    expect(mix.custom?.groups).toEqual(robinMix());
  });

  it('names mix files after the mix', () => {
    expect(mixFileName('Quiet  Morning!')).toBe('birdie-mix-quiet-morning.bim');
    expect(mixFileName('Café')).toBe('birdie-mix-cafe.bim');
    expect(mixFileName('★')).toBe('birdie-mix-mix.bim');
  });

  function robinMix(): GroupState[] {
    return [{ id: 'birds-robin#1', group: 'birds-robin', level: 20, position: 0.3, channels: { 'birds-robin-song': 'low' } }];
  }

  it('falls back to the default for missing, broken or old-format data', () => {
    expect(parseMix(null)).toEqual(DEFAULT_MIX);
    expect(parseMix('{not json')).toEqual(DEFAULT_MIX);
    expect(parseMix(JSON.stringify({ master: 50, channels: [] }))).toEqual(DEFAULT_MIX);
  });

  it('drops unknown groups, voices, settings and duplicate IDs, and clamps values', () => {
    const raw = JSON.stringify({
      master: 400,
      groups: [
        { id: 'x#1', group: 'gone', level: 50, channels: {} },
        {
          id: 'wind#1',
          group: 'wind',
          level: -5,
          position: 9,
          channels: { 'wind-breeze': 'moderate', 'wind-gusts': 'sometimes', 'birds-robin-song': 'low' },
        },
        { id: 'wind#1', group: 'wind', level: 70, channels: {} },
      ],
    });
    expect(parseMix(raw)).toEqual({
      master: 100,
      groups: [{ id: 'wind#1', group: 'wind', level: 0, position: 1, channels: { 'wind-breeze': 'moderate' } }],
      mode: null,
      savedId: null,
      base: null,
      custom: null,
    });
  });

  it('does not share the default object', () => {
    const a = parseMix(null);
    a.groups.pop();
    expect(parseMix(null).groups).toHaveLength(DEFAULT_MIX.groups.length);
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

  it('scales a followed sound to its own recent range, easing in and out', () => {
    let swing = NEW_SWING;
    expect(swingStep(swing, 0.4).activity).toBe(0.5);
    swing = swingStep(swingStep(swing, 0.2).swing, 0.6).swing;
    // One step moves only part of the way, so it does not flicker.
    const once = swingStep(swing, 0.6).activity;
    expect(once).toBeGreaterThan(swing.activity);
    expect(once).toBeLessThan(0.95);
    for (let i = 0; i < 60; i++) swing = swingStep(swing, 0.6).swing;
    expect(swing.activity).toBeGreaterThan(0.9);
  });

  it('goes dark while the followed sound is silent', () => {
    let swing = swingStep(NEW_SWING, 0.6).swing;
    for (let i = 0; i < 60; i++) swing = swingStep(swing, 0).swing;
    expect(swing.activity).toBeLessThan(0.01);
  });
});

describe('level meter', () => {
  it('jumps to a peak, holds the line, then lets it fall to the bottom', () => {
    let bar = meterStep(SILENT_METER, 0.5, 0.02);
    expect(bar.level).toBeCloseTo(-6.02, 1);
    expect(bar.held).toBe(bar.level);
    const top = bar.held;
    for (let i = 0; i < 10; i++) bar = meterStep(bar, 0, 0.1);
    expect(bar.held).toBe(top);
    expect(bar.level).toBeLessThan(top - 20);
    for (let i = 0; i < 10; i++) bar = meterStep(bar, 0, 0.1);
    expect(bar.held).toBeLessThan(top);
    for (let i = 0; i < 50; i++) bar = meterStep(bar, 0, 0.1);
    expect(bar).toEqual(SILENT_METER);
  });

  it('never puts the line below the bar, and restarts the hold on a new peak', () => {
    let bar = SILENT_METER;
    for (const peak of [0.1, 0.9, 0.3, 0.3, 1.5, 0.2, 0.2]) {
      bar = meterStep(bar, peak, 0.8);
      expect(bar.held).toBeGreaterThanOrEqual(bar.level);
    }
    expect(meterStep(bar, 2, 0.02).held).toBeCloseTo(6.02, 1);
  });

  it('turns red where the peak guard starts', () => {
    const over = (db: number) => 10 ** (db / 20);
    expect(softPeak(over(METER_ZONES.red - 0.1))).toBe(over(METER_ZONES.red - 0.1));
    expect(softPeak(over(METER_ZONES.red + 0.1))).toBeLessThan(over(METER_ZONES.red + 0.1));
    expect(meterHeight(METER_MIN_DB)).toBe(0);
    expect(meterHeight(20)).toBe(1);
  });
});

describe('chart channels', () => {
  it('gives each shade of a colour a different value, starting with the colour itself', () => {
    const shades = SHADES.map((_, i) => shade('#f47230', i));
    expect(shades[0]).toBe('#f47230');
    expect(new Set(shades).size).toBe(SHADES.length);
    for (const s of shades) expect(s).toMatch(/^#[0-9a-f]{6}$/);
    expect(shade('#f47230', SHADES.length)).toBe('#f47230');
  });

  it('reuses the lowest free shade', () => {
    expect(freeSlot([])).toBe(0);
    expect(freeSlot([0, 2])).toBe(1);
  });

  it('finds the band at a height, skipping silent channels', () => {
    expect(bandAt([0.5, 0, 0.3], 0.2)).toBe(0);
    expect(bandAt([0.5, 0, 0.3], 0.6)).toBe(2);
    expect(bandAt([0.5, 0, 0.3], 0.9)).toBe(-1);
    expect(bandAt([0, 0.4], 0)).toBe(1);
  });
});

describe('water split', () => {
  const oldWater = (id: string, channels: Record<string, string>, extra = {}) => ({
    id,
    group: 'water',
    level: 30,
    position: 0.2,
    channels,
    ...extra,
  });

  it('turns an old Water group into one group per kind of water', () => {
    const raw = JSON.stringify({
      groups: [
        oldWater('water#1', { 'water-rushing-stream': 'moderate', 'water-dripping': 'low', 'water-trickle': 'off' }),
        { id: 'water-rain#1', group: 'water-rain', level: 50, position: 0, channels: {} },
      ],
    });
    const { groups } = parseMix(raw);
    expect(groups).toEqual([
      {
        id: 'water-running#1',
        group: 'water-running',
        level: 30,
        position: 0.2,
        channels: { 'water-running-river': 'moderate', 'water-running-trickle': 'off' },
      },
      { id: 'water-rain#2', group: 'water-rain', level: 30, position: 0.2, channels: { 'water-rain-dripping': 'low' } },
      { id: 'water-rain#1', group: 'water-rain', level: 50, position: 0, channels: {} },
    ]);
  });

  it('keeps an old Water group with nothing set as Running water', () => {
    const { groups } = parseMix(JSON.stringify({ groups: [oldWater('water#1', {})] }));
    expect(groups.map((g) => g.group)).toEqual(['water-running']);
  });

  it('also applies to saved mixes', () => {
    const raw = JSON.stringify([{ id: 'mix-1', name: 'Pond', groups: [oldWater('water#1', { 'water-lake-shore': 'moderate' })] }]);
    expect(parseSaved(raw)[0].groups[0]).toMatchObject({
      group: 'water-shore',
      channels: { 'water-shore-lapping-waves': 'moderate' },
    });
  });

  it('splits an old Human-made group the same way', () => {
    const raw = JSON.stringify({ groups: [{ ...oldWater('human#1', { 'human-campfire': 'moderate' }), group: 'human' }] });
    expect(parseMix(raw).groups[0]).toMatchObject({
      id: 'human-camping#1',
      group: 'human-camping',
      channels: { 'human-camping-campfire': 'moderate' },
    });
  });

  it('turns the first Rushing stream into River in newer mixes too', () => {
    const group = { id: 'water-running#1', group: 'water-running', level: 45, position: 0 };
    const raw = JSON.stringify({ groups: [{ ...group, channels: { 'water-running-rushing-stream': 'moderate' } }] });
    expect(parseMix(raw).groups[0].channels).toEqual({ 'water-running-river': 'moderate' });
  });

  it('maps every renamed voice to a catalogued one', () => {
    for (const old of Object.keys(RENAMED_VOICES)) {
      expect(VOICES_BY_ID.has(currentVoice(old)), old).toBe(true);
    }
    expect(currentVoice('birds-robin-song')).toBe('birds-robin-song');
  });
});
