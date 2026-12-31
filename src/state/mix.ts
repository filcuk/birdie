// Pure mix logic: the groups in the mix, their channel settings, how they map
// to engine voices, and saving/loading. No Svelte or Web Audio here.

import type { EngineState, VoiceMix } from '../audio/engine';
import { CATEGORIES, GROUPS, GROUPS_BY_ID, VOICES_BY_ID, type Group } from '../data/catalogue';
import { BANGS, LINKS } from '../data/links';
import { MODES_BY_ID, type Mode } from '../data/modes';
import { MIX_EXTENSION } from './packed-file';

export const FREQUENCIES = ['off', 'low', 'moderate', 'frequent'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  off: 'Off',
  low: 'Low',
  moderate: 'Moderate',
  frequent: 'Frequent',
};

/** Short enough to sit beside the voice's name. */
export const FREQUENCY_SHORT: Record<Frequency, string> = {
  off: 'Off',
  low: 'Low',
  moderate: 'Mid',
  frequent: 'High',
};

/** Engine call rate (0–100) for each frequency step. */
export const FREQUENCY_RATE: Record<Frequency, number> = {
  off: 0,
  low: 30,
  moderate: 65,
  frequent: 100,
};

/** Setting a bed to "on" stores this; any value other than "off" means on. */
export const BED_ON: Frequency = 'moderate';

/** One group in the mix. The same catalogue group can appear several times. */
export interface GroupState {
  /** Unique within the mix, for example `birds-robin#2`. */
  id: string;
  /** Catalogue group ID. */
  group: string;
  /** 0–100, one volume for the whole group. */
  level: number;
  /** Where its calls come from, -1 (left) to 1 (right). */
  position: number;
  /** Setting per voice ID; missing means off. */
  channels: Record<string, Frequency>;
  /** Whether its voices follow other sounds when they can (see LINKS); missing means they do. */
  follow?: boolean;
  /** Silenced for now, keeping its level. Not an edit, and not kept in saved mixes. */
  muted?: boolean;
  /** Column its card was put in by hand (from 1), and how many there were then; missing when placed by itself. */
  column?: number;
  columns?: number;
}

/** A custom mix the user saved under a name. */
export interface SavedMix {
  id: string;
  name: string;
  /** What the user wrote about it on the back of its cassette; missing when nothing. */
  description?: string;
  groups: GroupState[];
}

/** An unsaved custom mix put aside by choosing a mode or saved mix. */
export interface Draft {
  groups: GroupState[];
  /** Saved mix it was edited from, if any. */
  base: string | null;
}

export interface MixState {
  master: number;
  /** Everything silenced, keeping the master volume. */
  muted?: boolean;
  groups: GroupState[];
  /** Built-in mode the groups came from, if unchanged. */
  mode: string | null;
  /** Saved mix the groups came from, if unchanged. */
  savedId: string | null;
  /** For an unsaved custom mix (no mode, no saved mix): the saved mix it was edited from. */
  base: string | null;
  /** The unsaved custom mix put aside by choosing a mode or saved mix; the Custom chip brings it back. */
  custom: Draft | null;
}

export const DEFAULT_LEVEL = 60;
export const NAME_LENGTH = 40;
/** As much as fits on the back of a cassette, with the list of sounds. */
export const DESCRIPTION_LENGTH = 160;

/** True when the current groups are an unsaved custom mix. */
export const isCustom = (mix: MixState) => mix.mode === null && mix.savedId === null;

/** Deep copy without mutes, for moving groups in and out of saved mixes. Safe on Svelte state proxies (which structuredClone rejects). */
export const cloneGroups = (groups: GroupState[]): GroupState[] =>
  groups.map(({ muted: _, ...g }) => ({ ...g, channels: { ...g.channels } }));

/** The groups of a mode, as a fresh mix (IDs numbered per group). */
export function modeGroups(mode: Mode): GroupState[] {
  const counts = new Map<string, number>();
  return mode.groups.map((g) => {
    const n = (counts.get(g.group) ?? 0) + 1;
    counts.set(g.group, n);
    return { id: `${g.group}#${n}`, group: g.group, level: g.level, position: g.position, channels: { ...g.channels } };
  });
}

/** What to keep aside when leaving the current groups: the current custom mix, or the one already aside. */
const putAside = (mix: MixState): Draft | null =>
  isCustom(mix) && mix.groups.length ? { groups: mix.groups, base: mix.base } : mix.custom;

/** A new mix with no groups; it has nothing to save yet. */
export const isBlank = (mix: MixState) => isCustom(mix) && mix.groups.length === 0 && mix.base === null;

/** Switches to groups loaded from a file, as an unsaved mix. An unsaved custom mix it replaces is kept. */
export function loadGroups(mix: MixState, groups: GroupState[]): MixState {
  return { ...mix, groups: cloneGroups(groups), mode: null, savedId: null, base: null, custom: putAside(mix) };
}

/** Starts a blank mix. Leaving an unsaved custom mix keeps it so it can be restored. */
export function newMix(mix: MixState): MixState {
  if (isBlank(mix)) return mix;
  return { ...mix, groups: [], mode: null, savedId: null, base: null, custom: putAside(mix) };
}

/** Switches to a mode. Leaving an unsaved custom mix keeps it so it can be restored. */
export function applyMode(mix: MixState, modeId: string): MixState {
  const mode = MODES_BY_ID.get(modeId);
  if (!mode) return mix;
  return { ...mix, groups: modeGroups(mode), mode: mode.id, savedId: null, base: null, custom: putAside(mix) };
}

/** Switches to a saved mix. Leaving an unsaved custom mix keeps it so it can be restored. */
export function applySaved(mix: MixState, saved: SavedMix): MixState {
  return { ...mix, groups: cloneGroups(saved.groups), mode: null, savedId: saved.id, base: null, custom: putAside(mix) };
}

/** Brings back the unsaved custom mix that was put aside. */
export function restoreCustom(mix: MixState): MixState {
  if (!mix.custom) return mix;
  return { ...mix, groups: mix.custom.groups, mode: null, savedId: null, base: mix.custom.base, custom: null };
}

/**
 * After an edit a saved mix stays itself (its copy is kept up to date with `editedSaved`);
 * anything else becomes an unsaved custom mix. That is now the latest unsaved mix, so an
 * older one put aside is dropped.
 */
export function edited(mix: MixState, groups: GroupState[]): MixState {
  if (mix.savedId) return { ...mix, groups };
  return { ...mix, groups, mode: null, savedId: null, base: isCustom(mix) ? mix.base : null, custom: null };
}

/** An edit, saved straight away when the mix is a saved one. */
export function editedSaved(mix: MixState, list: SavedMix[], groups: GroupState[]): { mix: MixState; list: SavedMix[] } {
  const next = edited(mix, groups);
  const id = next.savedId;
  return { mix: next, list: id ? list.map((m) => (m.id === id ? { ...m, groups: cloneGroups(groups) } : m)) : list };
}

/** Trims and shortens a mix name; empty names get a default. */
export function cleanName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim();
  return clean || 'My mix';
}

/** One paragraph, trimmed and shortened. */
export function cleanDescription(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_LENGTH).trim();
}

/** A saved mix with its description, left out when empty. */
function withDescription(m: SavedMix, text: unknown): SavedMix {
  const description = typeof text === 'string' ? cleanDescription(text) : '';
  const { description: _, ...rest } = m;
  return description ? { ...rest, description } : rest;
}

function nextSavedId(list: SavedMix[]): string {
  const used = list.map((m) => Number(m.id.replace(/^mix-/, '')) || 0);
  return `mix-${Math.max(0, ...used) + 1}`;
}

/** Saves the current groups as a new named mix and switches to it. */
export function saveMix(
  mix: MixState,
  list: SavedMix[],
  name: string,
  description = '',
): { mix: MixState; list: SavedMix[] } {
  const saved = withDescription({ id: nextSavedId(list), name: cleanName(name), groups: cloneGroups(mix.groups) }, description);
  return { list: [...list, saved], mix: { ...mix, mode: null, savedId: saved.id, base: null } };
}

export function renameSaved(list: SavedMix[], id: string, name: string): SavedMix[] {
  return list.map((m) => (m.id === id ? { ...m, name: cleanName(name) } : m));
}

export function describeSaved(list: SavedMix[], id: string, description: string): SavedMix[] {
  return list.map((m) => (m.id === id ? withDescription(m, description) : m));
}

/** Deletes a saved mix. If it is playing, its groups stay and become the unsaved custom mix. */
export function deleteSaved(mix: MixState, list: SavedMix[], id: string): { mix: MixState; list: SavedMix[] } {
  const out = { ...mix };
  if (out.savedId === id) {
    // The current groups become the unsaved mix; an older one put aside would be a second, hidden one.
    Object.assign(out, { savedId: null, base: null, custom: null });
  }
  if (out.base === id) out.base = null;
  if (out.custom?.base === id) out.custom = { ...out.custom, base: null };
  return { mix: out, list: list.filter((m) => m.id !== id) };
}

/** Adds a mix read from a file as a new saved mix and switches to it, like choosing it. */
export function importSaved(
  mix: MixState,
  list: SavedMix[],
  name: string,
  groups: GroupState[],
  description = '',
): { mix: MixState; list: SavedMix[] } {
  const saved = withDescription({ id: nextSavedId(list), name: cleanName(name), groups: cloneGroups(groups) }, description);
  return { list: [...list, saved], mix: applySaved(mix, saved) };
}

export const DEFAULT_MIX: MixState = {
  master: 80,
  groups: modeGroups(MODES_BY_ID.get('forest')!),
  mode: 'forest',
  savedId: null,
  base: null,
  custom: null,
};

/** New groups start with their first playable voice on, or their first voice if none can play yet. */
export function defaultChannels(group: Group, playable: (voice: string) => boolean): Record<string, Frequency> {
  const first = group.voices.find((v) => playable(v.id)) ?? group.voices[0];
  return first ? { [first.id]: 'moderate' } : {};
}

/** Whether a catalogue group has at least one voice that can be played; others cannot be added. */
export const canAdd = (groupId: string, playable: (voice: string) => boolean) =>
  !!GROUPS_BY_ID.get(groupId)?.voices.some((v) => playable(v.id));

/**
 * Adds a new copy of a catalogue group, placed somewhere between left and right.
 * A group with nothing playable yet is not added.
 */
export function addGroup(
  groups: GroupState[],
  groupId: string,
  playable: (voice: string) => boolean,
  rng: () => number = Math.random,
): GroupState[] {
  const group = GROUPS_BY_ID.get(groupId);
  if (!group || !canAdd(groupId, playable)) return groups;
  const used = groups
    .filter((g) => g.group === groupId)
    .map((g) => Number(g.id.split('#')[1]) || 0);
  const n = Math.max(0, ...used) + 1;
  return [
    ...groups,
    {
      id: `${groupId}#${n}`,
      group: groupId,
      level: DEFAULT_LEVEL,
      // + 0 turns a rounded -0 into 0, as it is once stored.
      position: Math.round((rng() * 1.4 - 0.7) * 100) / 100 + 0,
      channels: defaultChannels(group, playable),
    },
  ];
}

export function removeGroup(groups: GroupState[], id: string): GroupState[] {
  return groups.filter((g) => g.id !== id);
}

/**
 * Puts the cards where they were left by hand: group IDs down each column. The list then reads
 * down the columns. With one column only the order changes, so an arrangement made on a wider
 * screen is kept.
 */
export function arrangeGroups(groups: GroupState[], columns: readonly (readonly string[])[]): GroupState[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const out = columns.flatMap((ids, i) =>
    ids.flatMap((id) => {
      const g = byId.get(id);
      byId.delete(id);
      return g ? [columns.length > 1 ? { ...g, column: i + 1, columns: columns.length } : g] : [];
    }),
  );
  return [...out, ...byId.values()];
}

/** Catalogue group IDs in the order Add a sound lists them. */
const LISTED = CATEGORIES.flatMap((c) => GROUPS.filter((g) => g.category === c.id).map((g) => g.id));

/**
 * Puts groups in the order Add a sound lists them, copies by number, and lets go of where they
 * were put by hand. Returns the same list if there is nothing to do.
 */
export function sortGroups(groups: GroupState[]): GroupState[] {
  const copy = (g: GroupState) => Number(g.id.split('#')[1]) || 0;
  const out = [...groups].sort((a, b) => LISTED.indexOf(a.group) - LISTED.indexOf(b.group) || copy(a) - copy(b));
  if (out.every((g, i) => g === groups[i] && !g.columns)) return groups;
  return out.map(({ column: _, columns: __, ...g }) => g);
}

/**
 * The categories a mix holds, in the order Add a sound lists them, each with its share of
 * the mix: groups weighted by their volume, so louder insects mean more insect. A mix whose
 * volumes are all at zero counts each group once. Only the `limit` largest are kept (ties to
 * the earlier one).
 */
export function mixCategories(
  groups: readonly { group: string; level?: number }[],
  limit = Infinity,
): { category: string; share: number }[] {
  const counts = new Map<string, number>();
  const silent = groups.every((g) => (g.level ?? 1) <= 0);
  for (const g of groups) {
    const category = GROUPS_BY_ID.get(g.group)?.category;
    const weight = silent ? 1 : Math.max(0, g.level ?? 1);
    if (category && weight > 0) counts.set(category, (counts.get(category) ?? 0) + weight);
  }
  const order = CATEGORIES.map((c) => c.id).filter((id) => counts.has(id));
  const kept = [...order].sort((a, b) => counts.get(b)! - counts.get(a)!).slice(0, limit);
  const total = kept.reduce((n, id) => n + counts.get(id)!, 0);
  return order.filter((id) => kept.includes(id)).map((category) => ({ category, share: counts.get(category)! / total }));
}

/** Sets a group's volume. Moving the slider also unmutes it. */
export function setGroupLevel(groups: GroupState[], id: string, level: number): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, level, muted: undefined } : g));
}

export function setMuted(groups: GroupState[], id: string, muted: boolean): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, muted: muted || undefined } : g));
}

export function setChannel(groups: GroupState[], id: string, voice: string, setting: Frequency): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, channels: { ...g.channels, [voice]: setting } } : g));
}

/** Lets a group's voices follow the sounds they can, or go their own way. */
export function setFollow(groups: GroupState[], id: string, follow: boolean): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, follow } : g));
}

/** Whether a group is set to follow; on unless switched off. */
export const follows = (group: GroupState) => group.follow ?? true;

export const isOn = (setting: Frequency | undefined) => setting !== undefined && setting !== 'off';

/**
 * Display names: "Robin", then "Robin 2", "Robin 3" for further copies, in the
 * order they were added, so rearranging does not swap their names.
 */
export function groupLabels(groups: GroupState[]): Map<string, string> {
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  const copy = (g: GroupState) => Number(g.id.split('#')[1]) || 0;
  for (const g of [...groups].sort((a, b) => copy(a) - copy(b))) {
    const n = (seen.get(g.group) ?? 0) + 1;
    seen.set(g.group, n);
    const name = GROUPS_BY_ID.get(g.group)?.name ?? g.group;
    out.set(g.id, n === 1 ? name : `${name} ${n}`);
  }
  return out;
}

export interface EngineVoice {
  /** Unique per group copy and voice, for example `birds-robin#2/birds-robin-song`. */
  key: string;
  sound: string;
  mix: VoiceMix;
}

export const voiceKey = (groupId: string, voice: string) => `${groupId}/${voice}`;
export const groupOfKey = (key: string) => key.split('/')[0];
export const voiceOfKey = (key: string) => key.split('/')[1];

/**
 * The voices that `voice` in group copy `id` can follow right now: a leader that is on in the same
 * copy, else in the first copy that has one; for one that is startled, everything there is to startle it.
 */
export function findLeaders(groups: GroupState[], id: string, voice: string): { key: string; voice: string }[] {
  const link = LINKS[voice];
  if (!link) return [];
  const ownFirst = [...groups.filter((g) => g.id === id), ...groups.filter((g) => g.id !== id)];
  const all = ownFirst.flatMap((g) => link.leaders.filter((v) => isOn(g.channels[v])).map((v) => ({ key: voiceKey(g.id, v), voice: v })));
  return link.startle ? all : all.slice(0, 1);
}

/** The first of them, or null if there is none. */
export const findLeader = (groups: GroupState[], id: string, voice: string) => findLeaders(groups, id, voice)[0] ?? null;

/**
 * Every leader in another group that the switched-on voices of a group can follow
 * right now, without repeats. A leader in the same group is always followed, so it
 * has no switch.
 */
export function groupLeaders(groups: GroupState[], group: GroupState): { key: string; voice: string }[] {
  const out = new Map<string, { key: string; voice: string }>();
  for (const [voice, setting] of Object.entries(group.channels)) {
    if (!isOn(setting)) continue;
    for (const leader of findLeaders(groups, group.id, voice)) if (groupOfKey(leader.key) !== group.id) out.set(leader.key, leader);
  }
  return [...out.values()];
}

/** Isolates one more voice, or stops isolating it. */
export const toggleSolo = (solo: readonly string[], key: string): string[] =>
  solo.includes(key) ? solo.filter((k) => k !== key) : [...solo, key];

/** Isolated voices that are still switched on in the mix; isolation ends when none are left. */
/** Keys of the switched-on voices in groups of one category. */
export const categoryKeys = (groups: GroupState[], category: string): string[] =>
  groups
    .filter((g) => GROUPS_BY_ID.get(g.group)?.category === category)
    .flatMap((g) => Object.keys(g.channels).filter((v) => isOn(g.channels[v])).map((v) => voiceKey(g.id, v)));

/** Keys of the switched-on voices of one group copy. */
export const groupKeys = (groups: GroupState[], id: string): string[] => {
  const g = groups.find((x) => x.id === id);
  return g ? Object.keys(g.channels).filter((v) => isOn(g.channels[v])).map((v) => voiceKey(g.id, v)) : [];
};

/** Isolates all of `keys`, or stops isolating them once they all are. */
function toggleKeys(solo: readonly string[], keys: string[]): string[] {
  if (keys.length && keys.every((k) => solo.includes(k))) return solo.filter((k) => !keys.includes(k));
  return [...solo, ...keys.filter((k) => !solo.includes(k))];
}

/** Isolates every voice of a category, or stops isolating them once they all are. */
export const toggleCategorySolo = (solo: readonly string[], groups: GroupState[], category: string) =>
  toggleKeys(solo, categoryKeys(groups, category));

/** Isolates every voice of a group copy, or stops isolating them once they all are. */
export const toggleGroupSolo = (solo: readonly string[], groups: GroupState[], id: string) =>
  toggleKeys(solo, groupKeys(groups, id));

/** Whether every switched-on voice of these keys is isolated (and there is one). */
export const allSoloed = (solo: readonly string[], keys: string[]) => keys.length > 0 && keys.every((k) => solo.includes(k));

/**
 * Isolated voices for showing: whole categories by their ID, then whole group
 * copies by their ID, and the voice keys left over.
 */
export function soloParts(
  groups: GroupState[],
  solo: readonly string[],
): { categories: string[]; groups: string[]; keys: string[] } {
  const categories: string[] = [];
  const whole: string[] = [];
  const covered = new Set<string>();
  for (const c of new Set(groups.map((g) => GROUPS_BY_ID.get(g.group)?.category ?? ''))) {
    const keys = categoryKeys(groups, c);
    if (!allSoloed(solo, keys)) continue;
    categories.push(c);
    for (const k of keys) covered.add(k);
  }
  for (const g of groups) {
    const keys = groupKeys(groups, g.id);
    // A group of one voice reads just as well by the voice's own name.
    if (keys.length < 2 || keys.some((k) => covered.has(k)) || !allSoloed(solo, keys)) continue;
    whole.push(g.id);
    for (const k of keys) covered.add(k);
  }
  return { categories, groups: whole, keys: solo.filter((k) => !covered.has(k)) };
}

export const keepSolo = (solo: readonly string[], groups: GroupState[]): string[] =>
  solo.filter((key) => groups.some((g) => g.id === groupOfKey(key) && isOn(g.channels[voiceOfKey(key)])));

/** What to listen for in a leader that startles: its own calls, or one kind of event in a bed. */
const startler = ({ key, voice }: { key: string; voice: string }) => (BANGS[voice] ? { key, sound: BANGS[voice], sudden: true } : { key, sound: voice });

/**
 * Every voice that should be playing, one per group copy and switched-on channel.
 * Voices in muted groups stay, marked as muted, so they carry on unheard and what follows them still can.
 * With `solo` keys, only those voices are heard, even in a muted group.
 */
export function engineVoices(groups: GroupState[], solo: readonly string[] = []): EngineVoice[] {
  const out: EngineVoice[] = [];
  for (const g of groups) {
    for (const [voice, setting] of Object.entries(g.channels)) {
      if (!isOn(setting)) continue;
      const muted = solo.length ? !solo.includes(voiceKey(g.id, voice)) : g.muted;
      const mix: VoiceMix = {
        level: g.level,
        rate: FREQUENCY_RATE[setting],
        position: g.position,
        ...(muted && { muted: true }),
      };
      // Within a group following is implied; the switch only covers other groups.
      const [leader, ...others] = findLeaders(groups, g.id, voice).filter((l) => groupOfKey(l.key) === g.id || follows(g));
      if (leader) {
        const { lag, level, keep, startle } = LINKS[voice];
        mix.follow = { key: leader.key, lag, level, ...(keep !== undefined && { keep }), ...(startle && { startle: { by: [leader, ...others].map(startler), alarm: startle === 'alarm' } }) };
      }
      out.push({ key: voiceKey(g.id, voice), sound: voice, mix });
    }
  }
  return out;
}

const clamp = (x: unknown, lo: number, hi: number, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;

/**
 * Voices that moved when Water and Human-made were split into groups, or were
 * renamed since: the first Rushing stream sounded like a river (old ID → new ID).
 */
export const RENAMED_VOICES: Record<string, string> = {
  'water-rushing-stream': 'water-running-river',
  'water-running-rushing-stream': 'water-running-river',
  'water-trickle': 'water-running-trickle',
  'water-babbling-brook': 'water-running-babbling-brook',
  'water-lake-shore': 'water-shore-lapping-waves',
  'water-waterfall': 'water-waterfall-waterfall',
  'water-light-rain': 'water-rain-light-rain',
  'water-rain-on-leaves': 'water-rain-rain-on-leaves',
  'water-dripping': 'water-rain-dripping',
  'human-campfire': 'human-camping-campfire',
  'human-city-traffic': 'human-city-city-traffic',
  'human-church-bells': 'human-countryside-church-bells',
  'human-train-passing': 'human-countryside-train-passing',
  'human-city-church-bells': 'human-countryside-church-bells',
  'human-city-train-passing': 'human-countryside-train-passing',
  'human-distant-voices': 'human-crowd-distant-voices',
};

/** Old single groups that were split, and the group they become when none of their voices had a setting. */
const SPLIT_GROUPS: Record<string, string> = { water: 'water-running', human: 'human-camping' };

/** New ID for a voice that was renamed, else the ID itself. */
export const currentVoice = (id: string) => RENAMED_VOICES[id] ?? id;

/**
 * Stored mixes from before a split have one `water` (or `human`) group holding
 * every kind. It becomes one group per kind with a setting, keeping its level
 * and position (the first kind if none had one).
 */
function splitOldGroups(list: Record<string, unknown>[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const used = new Map<string, number>();
  const nextId = (group: string) => {
    const taken = list.filter((g) => g?.group === group).map((g) => Number(String(g.id).split('#')[1]) || 0);
    const n = Math.max(0, used.get(group) ?? 0, ...taken) + 1;
    used.set(group, n);
    return `${group}#${n}`;
  };
  for (const g of list) {
    const fallback = SPLIT_GROUPS[String(g?.group)];
    if (!fallback) {
      out.push(g);
      continue;
    }
    const byGroup = new Map<string, Record<string, unknown>>();
    for (const [voice, setting] of Object.entries((g.channels ?? {}) as Record<string, unknown>)) {
      const group = VOICES_BY_ID.get(currentVoice(voice))?.group;
      if (!group) continue;
      if (!byGroup.has(group)) byGroup.set(group, {});
      byGroup.get(group)![currentVoice(voice)] = setting;
    }
    if (!byGroup.size) byGroup.set(fallback, {});
    for (const [group, channels] of byGroup) out.push({ ...g, id: nextId(group), group, channels });
  }
  return out;
}

const isColumn = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0;

function parseGroups(list: unknown): GroupState[] {
  const groups: GroupState[] = [];
  if (!Array.isArray(list)) return groups;
  for (const g of splitOldGroups(list as Record<string, unknown>[])) {
    const catalogue = typeof g?.group === 'string' ? GROUPS_BY_ID.get(g.group) : undefined;
    const id = typeof g?.id === 'string' ? g.id : '';
    if (!catalogue || !id || groups.some((x) => x.id === id)) continue;
    const channels: Record<string, Frequency> = {};
    const saved = Object.fromEntries(
      Object.entries((g.channels ?? {}) as Record<string, unknown>).map(([voice, setting]) => [currentVoice(voice), setting]),
    );
    for (const voice of catalogue.voices) {
      const setting = saved[voice.id];
      if (FREQUENCIES.includes(setting as Frequency)) channels[voice.id] = setting as Frequency;
    }
    groups.push({
      id,
      group: catalogue.id,
      level: Math.round(clamp(g.level, 0, 100, DEFAULT_LEVEL)),
      position: clamp(g.position, -1, 1, 0),
      channels,
      ...(typeof g.follow === 'boolean' && { follow: g.follow }),
      ...(g.muted === true && { muted: true }),
      ...(isColumn(g.column) && isColumn(g.columns) && g.column <= g.columns && { column: g.column, columns: g.columns }),
    });
  }
  return groups;
}

/**
 * Reads the stored mix, dropping anything unknown or malformed. Falls back to
 * the default mix. References to saved mixes that no longer exist are dropped.
 */
export function parseMix(raw: string | null, saved: SavedMix[] = []): MixState {
  if (!raw) return structuredClone(DEFAULT_MIX);
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!Array.isArray(data.groups)) return structuredClone(DEFAULT_MIX);
    const savedRef = (x: unknown) => (typeof x === 'string' && saved.some((m) => m.id === x) ? x : null);
    const mode = typeof data.mode === 'string' && MODES_BY_ID.has(data.mode) ? data.mode : null;
    const savedId = mode ? null : savedRef(data.savedId);
    const draft = data.custom as Record<string, unknown> | unknown[] | null | undefined;
    // Older versions stored the put-aside mix as a bare group list.
    const custom: Draft | null = Array.isArray(draft)
      ? { groups: parseGroups(draft), base: null }
      : draft && Array.isArray(draft.groups)
        ? { groups: parseGroups(draft.groups), base: savedRef(draft.base) }
        : null;
    return {
      master: Math.round(clamp(data.master, 0, 100, DEFAULT_MIX.master)),
      ...(data.muted === true && { muted: true }),
      groups: parseGroups(data.groups),
      mode,
      savedId,
      base: mode || savedId ? null : savedRef(data.base),
      custom,
    };
  } catch {
    return structuredClone(DEFAULT_MIX);
  }
}

/** Reads the saved mixes list, dropping malformed entries and duplicate IDs. */
export function parseSaved(raw: string | null): SavedMix[] {
  try {
    const data = JSON.parse(raw ?? '[]') as unknown;
    if (!Array.isArray(data)) return [];
    const out: SavedMix[] = [];
    for (const m of data as Record<string, unknown>[]) {
      if (typeof m?.id !== 'string' || !m.id || out.some((x) => x.id === m.id)) continue;
      out.push(withDescription({ id: m.id, name: cleanName(typeof m.name === 'string' ? m.name : ''), groups: parseGroups(m.groups) }, m.description));
    }
    return out;
  } catch {
    return [];
  }
}

/** A mix as a file to share: plain JSON, marked as Birdie's so other files are turned away. */
export function mixFile(name: string, groups: GroupState[], description = ''): string {
  const text = cleanDescription(description);
  return JSON.stringify(
    { app: 'birdie', kind: 'mix', version: 1, name: cleanName(name), ...(text && { description: text }), groups: cloneGroups(groups) },
    null,
    2,
  );
}

/**
 * Reads a mix file, dropping anything unknown and groups with nothing playable; null if it is
 * not a Birdie mix with at least one such group left.
 */
export function parseMixFile(
  text: string,
  playable: (voice: string) => boolean = () => true,
): { name: string; description?: string; groups: GroupState[] } | null {
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    if (data?.app !== 'birdie' || data.kind !== 'mix') return null;
    const groups = parseGroups(data.groups)
      .filter((g) => canAdd(g.group, playable))
      .map(({ muted: _, ...g }) => g);
    if (!groups.length) return null;
    const description = typeof data.description === 'string' ? cleanDescription(data.description) : '';
    return { name: cleanName(typeof data.name === 'string' ? data.name : ''), ...(description && { description }), groups };
  } catch {
    return null;
  }
}

/** File name for a mix: `birdie-mix-quiet-morning.bim`. */
export function mixFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `birdie-mix-${slug || 'mix'}${MIX_EXTENSION}`;
}

export function serializeMix(mix: MixState): string {
  return JSON.stringify(mix);
}

/**
 * What auto-pause should do after the mix changed: pause when nothing playable
 * is on while playing, resume when something is on again after an auto-pause.
 * A manual pause (autoPaused false) is never undone.
 */
export function autoPauseAction(
  audible: boolean,
  status: EngineState,
  autoPaused: boolean,
): 'pause' | 'resume' | null {
  if (!audible && (status === 'playing' || status === 'loading')) return 'pause';
  if (audible && autoPaused && status === 'paused') return 'resume';
  return null;
}
