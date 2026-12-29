// Pure mix logic: the groups in the mix, their channel settings, how they map
// to engine voices, and saving/loading. No Svelte or Web Audio here.

import type { EngineState, VoiceMix } from '../audio/engine';
import { GROUPS_BY_ID, type Group } from '../data/catalogue';
import { MODES_BY_ID, type Mode } from '../data/modes';

export const FREQUENCIES = ['off', 'low', 'moderate', 'frequent'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  off: 'Off',
  low: 'Low',
  moderate: 'Moderate',
  frequent: 'Frequent',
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
}

export interface MixState {
  master: number;
  groups: GroupState[];
  /** Mode the groups came from, or null once edited (a custom mix). */
  mode: string | null;
  /** The custom mix that was replaced by choosing a mode, so it can be brought back. */
  custom: GroupState[] | null;
}

export const DEFAULT_LEVEL = 60;

/** The groups of a mode, as a fresh mix (IDs numbered per group). */
export function modeGroups(mode: Mode): GroupState[] {
  const counts = new Map<string, number>();
  return mode.groups.map((g) => {
    const n = (counts.get(g.group) ?? 0) + 1;
    counts.set(g.group, n);
    return { id: `${g.group}#${n}`, group: g.group, level: g.level, position: g.position, channels: { ...g.channels } };
  });
}

/** Switches to a mode. Leaving a custom mix keeps it in `custom` so it can be restored. */
export function applyMode(mix: MixState, modeId: string): MixState {
  const mode = MODES_BY_ID.get(modeId);
  if (!mode) return mix;
  const custom = mix.mode === null ? mix.groups : mix.custom;
  return { ...mix, groups: modeGroups(mode), mode: mode.id, custom };
}

/** Brings back the custom mix replaced by a mode. */
export function restoreCustom(mix: MixState): MixState {
  if (!mix.custom) return mix;
  return { ...mix, groups: mix.custom, mode: null, custom: null };
}

/** After any edit the mix is custom; an older stashed custom mix is dropped. */
export function edited(mix: MixState, groups: GroupState[]): MixState {
  return { ...mix, groups, mode: null, custom: null };
}

export const DEFAULT_MIX: MixState = {
  master: 80,
  groups: modeGroups(MODES_BY_ID.get('forest')!),
  mode: 'forest',
  custom: null,
};

/** New groups start with their first playable voice on, or their first voice if none can play yet. */
export function defaultChannels(group: Group, playable: (voice: string) => boolean): Record<string, Frequency> {
  const first = group.voices.find((v) => playable(v.id)) ?? group.voices[0];
  return first ? { [first.id]: 'moderate' } : {};
}

/** Adds a new copy of a catalogue group, placed somewhere between left and right. */
export function addGroup(
  groups: GroupState[],
  groupId: string,
  playable: (voice: string) => boolean,
  rng: () => number = Math.random,
): GroupState[] {
  const group = GROUPS_BY_ID.get(groupId);
  if (!group) return groups;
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
      position: Math.round((rng() * 1.4 - 0.7) * 100) / 100,
      channels: defaultChannels(group, playable),
    },
  ];
}

export function removeGroup(groups: GroupState[], id: string): GroupState[] {
  return groups.filter((g) => g.id !== id);
}

export function setGroupLevel(groups: GroupState[], id: string, level: number): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, level } : g));
}

export function setChannel(groups: GroupState[], id: string, voice: string, setting: Frequency): GroupState[] {
  return groups.map((g) => (g.id === id ? { ...g, channels: { ...g.channels, [voice]: setting } } : g));
}

export const isOn = (setting: Frequency | undefined) => setting !== undefined && setting !== 'off';

/** Display names: "Robin", then "Robin 2", "Robin 3" for further copies, in mix order. */
export function groupLabels(groups: GroupState[]): Map<string, string> {
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  for (const g of groups) {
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

/** Every voice that should be playing, one per group copy and switched-on channel. */
export function engineVoices(groups: GroupState[]): EngineVoice[] {
  const out: EngineVoice[] = [];
  for (const g of groups) {
    for (const [voice, setting] of Object.entries(g.channels)) {
      if (!isOn(setting)) continue;
      out.push({
        key: voiceKey(g.id, voice),
        sound: voice,
        mix: { level: g.level, rate: FREQUENCY_RATE[setting], position: g.position },
      });
    }
  }
  return out;
}

const clamp = (x: unknown, lo: number, hi: number, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;

function parseGroups(list: unknown): GroupState[] {
  const groups: GroupState[] = [];
  if (!Array.isArray(list)) return groups;
  for (const g of list as Record<string, unknown>[]) {
    const catalogue = typeof g?.group === 'string' ? GROUPS_BY_ID.get(g.group) : undefined;
    const id = typeof g?.id === 'string' ? g.id : '';
    if (!catalogue || !id || groups.some((x) => x.id === id)) continue;
    const channels: Record<string, Frequency> = {};
    const saved = (g.channels ?? {}) as Record<string, unknown>;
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
    });
  }
  return groups;
}

/** Reads a saved mix, dropping anything unknown or malformed. Falls back to the default mix. */
export function parseMix(raw: string | null): MixState {
  if (!raw) return structuredClone(DEFAULT_MIX);
  try {
    const data = JSON.parse(raw) as { master?: unknown; groups?: unknown; mode?: unknown; custom?: unknown };
    if (!Array.isArray(data.groups)) return structuredClone(DEFAULT_MIX);
    const mode = typeof data.mode === 'string' && MODES_BY_ID.has(data.mode) ? data.mode : null;
    return {
      master: Math.round(clamp(data.master, 0, 100, DEFAULT_MIX.master)),
      groups: parseGroups(data.groups),
      mode,
      custom: Array.isArray(data.custom) ? parseGroups(data.custom) : null,
    };
  } catch {
    return structuredClone(DEFAULT_MIX);
  }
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
