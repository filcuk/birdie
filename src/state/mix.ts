// Pure mix logic: the list of voice channels, how their controls map to the
// engine, and saving/loading. No Svelte or Web Audio here.

import type { VoiceMix } from '../audio/engine';
import { VOICES_BY_ID } from '../data/catalogue';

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

export interface ChannelState {
  voice: string;
  /** 0–100. */
  level: number;
  /** Only used by call voices. */
  frequency: Frequency;
}

export interface MixState {
  master: number;
  channels: ChannelState[];
}

export const DEFAULT_LEVEL = 60;

export const DEFAULT_MIX: MixState = {
  master: 80,
  channels: [
    { voice: 'wind-breeze', level: 40, frequency: 'moderate' },
    { voice: 'trees-rustling-leaves', level: 30, frequency: 'moderate' },
    { voice: 'birds-blackbird-chirp', level: 60, frequency: 'moderate' },
    { voice: 'birds-robin-chirp', level: 50, frequency: 'low' },
  ],
};

export function toVoiceMix(ch: ChannelState): VoiceMix {
  return { level: ch.level, rate: FREQUENCY_RATE[ch.frequency] };
}

/** Adds a voice once; adding one that is already there changes nothing. */
export function addChannel(channels: ChannelState[], voice: string): ChannelState[] {
  if (!VOICES_BY_ID.has(voice) || channels.some((c) => c.voice === voice)) return channels;
  return [...channels, { voice, level: DEFAULT_LEVEL, frequency: 'moderate' }];
}

export function removeChannel(channels: ChannelState[], voice: string): ChannelState[] {
  return channels.filter((c) => c.voice !== voice);
}

export function updateChannel(
  channels: ChannelState[],
  voice: string,
  change: Partial<Omit<ChannelState, 'voice'>>,
): ChannelState[] {
  return channels.map((c) => (c.voice === voice ? { ...c, ...change } : c));
}

const clamp = (x: unknown, fallback: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(100, Math.max(0, Math.round(x))) : fallback;

/** Reads a saved mix, dropping anything unknown or malformed. Falls back to the default mix. */
export function parseMix(raw: string | null): MixState {
  if (!raw) return structuredClone(DEFAULT_MIX);
  try {
    const data = JSON.parse(raw) as { master?: unknown; channels?: unknown };
    const channels: ChannelState[] = [];
    if (Array.isArray(data.channels)) {
      for (const c of data.channels as Record<string, unknown>[]) {
        const voice = typeof c?.voice === 'string' ? c.voice : '';
        if (!VOICES_BY_ID.has(voice) || channels.some((x) => x.voice === voice)) continue;
        const frequency = FREQUENCIES.includes(c.frequency as Frequency) ? (c.frequency as Frequency) : 'moderate';
        channels.push({ voice, level: clamp(c.level, DEFAULT_LEVEL), frequency });
      }
    }
    return { master: clamp(data.master, DEFAULT_MIX.master), channels };
  } catch {
    return structuredClone(DEFAULT_MIX);
  }
}

export function serializeMix(mix: MixState): string {
  return JSON.stringify(mix);
}
