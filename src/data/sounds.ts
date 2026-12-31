// Engine definitions for the voices that can play today. IDs match `VOICES`
// in catalogue.ts. Beds are synthesised, and so are dripping and footsteps (from real pieces).
// Other calls use approved recordings (recordings.json); some birds without one
// get a synthesised chirp.

import type { CallTiming } from '../audio/curves';
import type { DriftSpec } from '../audio/modulation';
import type { BedGenerator } from '../synth/beds';
import type { AccentKind, CallGenerator } from '../synth/calls';
import { VOICES_BY_ID, type CategoryId } from './catalogue';
import { NEEDS, type MaterialName } from '../synth/material';
import material from './material.json';
import recordings from './recordings.json';

export interface Credit {
  author: string;
  /** Page the recording came from. */
  source: string;
  /** For example "CC0 1.0" or "CC BY 4.0". */
  licence: string;
}

export interface BedSound {
  id: string;
  category: CategoryId;
  type: 'bed';
  generator: BedGenerator;
  /** Filter the texture passes through; its frequency drifts within `drift.frequency.range`. */
  filter: BiquadFilterType;
  q: number;
  /** Level is a plain gain. It goes above 1 where a narrow filter leaves little of the texture. */
  drift: { frequency: DriftSpec; level: DriftSpec };
  /** IDs in `ACCENTS`: rare events the engine drops into the bed, each kind at its own pace. */
  accents?: string[];
}

export interface CallSound {
  id: string;
  category: CategoryId;
  type: 'call';
  timing: CallTiming;
  /** Paths under `public/`, one per clip. When empty, `generator` is used. */
  files: string[];
  credits: Credit[];
  /** Where each recorded clip came from, for reporting bad clips; `files` names the recording of each clip when there are several. */
  origin?: { file: string; starts: number[]; files?: string[] };
  /** The clips are put together from pieces of the recording (creaking wood), not cut from it whole. */
  arranged?: boolean;
  generator: CallGenerator;
}

export type Sound = BedSound | CallSound;

/** A rare event that belongs to a bed. Not a voice: it has no switch and is as loud as its bed. */
export type AccentSound = CallSound & { name: string };

/** Pieces of recordings that synthesised sounds are arranged from, written by `scripts/prepare_clips.py`. */
export const MATERIAL: Record<MaterialName, { file: string; slot: number; credits: Credit[] }> = material;

export const materialFor = (sound: Sound): MaterialName[] =>
  (sound.type === 'bed' ? NEEDS[sound.generator] : sound.files.length ? [] : NEEDS[sound.generator.kind]) ?? [];

/**
 * How a sound is made: played from a real recording, arranged from pieces of real recordings, or
 * synthesised. Worked out from the sound itself, so no list has to be kept.
 */
export type Making = 'recorded' | 'arranged' | 'synthesised';

export function makingOf(sound: Sound): Making {
  // Single notes are put into phrases as they play.
  if (sound.type === 'call' && sound.files.length) return sound.arranged || sound.timing.pattern === 'phrases' ? 'arranged' : 'recorded';
  return materialFor(sound).length || accentsOf(sound).some((a) => a.files.length) ? 'arranged' : 'synthesised';
}

/** The rare events of a bed. */
const accentsOf = (sound: Sound) => (sound.type === 'bed' ? ACCENTS.filter((a) => sound.accents?.includes(a.id)) : []);

/** Everyone whose recording is heard in a sound or its rare events, without repeats. */
export function creditsFor(sound: Sound): Credit[] {
  const all = [...(sound.type === 'call' ? sound.credits : accentsOf(sound).flatMap((a) => a.credits)), ...materialFor(sound).flatMap((m) => MATERIAL[m].credits)];
  return [...new Map(all.map((c) => [c.source, c])).values()];
}

export interface AuthorCredits {
  author: string;
  licence: string;
  /** Their recordings, each with the IDs of the sounds it is heard in. */
  works: { source: string; sounds: string[] }[];
}

/** Credits gathered by author, in the order of the sounds. An author using two licences is listed under each. */
export function creditsByAuthor(sounds: readonly Sound[]): AuthorCredits[] {
  const out = new Map<string, AuthorCredits>();
  for (const sound of sounds) {
    for (const { author, licence, source } of creditsFor(sound)) {
      const id = `${author}|${licence}`;
      const entry = out.get(id) ?? { author, licence, works: [] };
      out.set(id, entry);
      const work = entry.works.find((w) => w.source === source);
      if (work) work.sounds.push(sound.id);
      else entry.works.push({ source, sounds: [sound.id] });
    }
  }
  return [...out.values()];
}

/** A bird's own pitch and speed stay within ±1.5 % of its recording, so it still sounds like its species. */
const BIRD_PITCH = 0.015;

/**
 * Birdsong as the species sings it. Song lengths and pauses are the 10th to 90th percentiles measured
 * in each source recording (phrases found as in `scripts/prepare_clips.py`). `busiestGap` lets a bird
 * at the top of the slider sing about two thirds of the time: 1.5 times its song and pause.
 */
const song = (busiestGap: number, songPause: [number, number], more: Partial<CallTiming> = {}): CallTiming => ({
  busiestGap, quietestGap: 90, pattern: 'bouts', songPause, pitchSpread: BIRD_PITCH, ...more,
});

/** Average gaps between calls (slider at full / just above zero), by voice ID or by kind of sound. */
const TIMING: Record<string, CallTiming> = {
  // Bird calls (alarm calls and stand-ins): runs of a few.
  chirp: { busiestGap: 4, quietestGap: 60, pattern: 'runs', pitchSpread: BIRD_PITCH },
  // Songs 1.4–3.3 s, pauses 1.1–8.0 s (freesound 811988); Sussex Wildlife Trust gives verses of about 3 s and
  // pauses of 3–5 s. Each song differs from the last (Todt's work, summarised in bioRxiv 10.1101/505206).
  'birds-blackbird-song': song(10, [1.1, 8]),
  // Songs 0.7–5.6 s (median 3.2), pauses 0.6–2.8 s (freesound 725331); phrases vary from one to the next.
  'birds-robin-song': song(7, [0.6, 2.8]),
  // Songs 1.3–2.5 s, pauses 1.9–6.1 s (freesound 346066), where neighbouring songs match far more often than
  // distant ones. One song type is sung for 30 s to 10 min before the next (Krebs 1976, Behav. Ecol.
  // Sociobiol. 1: 215–227): at about 5.7 s a song, 5 to 105 songs.
  'birds-great-tit-song': song(8.5, [1.9, 6.1], { repertoire: 'repeats', runSongs: [5, 105] }),
  // Whole songs of about 8 s, pauses 1.1–5.1 s (freesound 734533). Its songs do not repeat in that recording;
  // the repeats Kroodsma (1980) found are in the North American winter wren, another species today.
  'birds-wren-song': song(16, [1.1, 5.1]),
  // Screeches come one at a time, about every 38 to 50 s, and in courtship only a few seconds apart (Sound
  // Approach, Common Barn Owl, books.soundapproach.co.uk/?p=4410); 9.4 s apart in its recording (BL W TYTO ALBA R1 C16).
  'birds-barn-owl-call': { busiestGap: 10, quietestGap: 50, pitchSpread: BIRD_PITCH },
  // Measured the same way in the recordings kept as candidates (sources in scripts/prepare_clips.py), median
  // song and pause in brackets.
  // Phrases 0.9–1.9 s (1.2), pauses 0.8–1.7 s (1.4) (BL W1CDR0000636 BD11).
  'birds-mistle-thrush-song': song(4, [0.8, 1.7]),
  // Phrases 0.6–2.1 s (1.0), pauses 0.6–5.5 s (1.6) (freesound 117103); each phrase is repeated within itself.
  'birds-song-thrush-song': song(4, [0.6, 5.5]),
  // Songs 0.8–1.7 s (1.0), pauses 4.5–8.4 s (7.2) (BL W1CDR0000253 BD17).
  'birds-black-redstart-song': song(12, [4.5, 8.4]),
  // Songs 2.7–3.2 s (2.9), pauses 3.3–4.3 s (3.9) (freesound 681378).
  'birds-chiffchaff-song': song(10, [3.3, 4.3]),
  // Songs 2.6–7.5 s (5.0), pauses 0.3–4.4 s (1.7) (freesound 580680).
  'birds-marsh-warbler-song': song(10, [0.3, 4.4]),
  // Songs 1.0–2.7 s (2.5), pauses 2.9–11.5 s (6.6) (freesound 725328). A chaffinch repeats one song type
  // before changing; its five clips are all one type (spectra correlate at 0.83–0.92, against about 0.27 between
  // the great tit's types), so changing clips is the same song sung again.
  'birds-chaffinch-song': song(14, [2.9, 11.5]),
  // 'Goo-ko' every 1 to 1.5 s in groups of 10 to 20 (Wikipedia); clips of one or two calls, 0.8–1.8 s (1.1), with
  // 0.4–2.4 s (0.9) between them (freesound 72699).
  'birds-cuckoo-call': song(3, [0.4, 2.4]),
  // Calls 0.5–0.9 s (0.6), 0.7–3.9 s (1.5) apart (BL W PYRRHOCORAX PYRRHOCORAX R1 C17).
  'birds-chough-call': song(3, [0.7, 3.9]),
  // Calls 1.3–4.9 s (2.5), 4.8–16.7 s (13.1) apart (freesound 565300).
  'birds-curlew-call': song(23, [4.8, 16.7]),
  // Hoots and calls 0.5–1.7 s (0.8), 1.0–13.6 s (1.7) apart, several owls answering (freesound 116663).
  'birds-tawny-owl-call': song(4, [1, 13.6]),
  // Songs 2.3–5.4 s (4.3), pauses 0.6–4.0 s (2.1) (BL 022A-WA03044X0023-0007M0).
  'birds-white-browed-robin-chat-song': song(10, [0.6, 4]),
  // Calls 0.9–1.0 s, 1.6–2.7 s (1.7) apart (BL 022A-WA03044X0017-0013M0).
  'birds-red-chested-cuckoo-call': song(4, [1.6, 2.7]),
  // Duets 0.9–1.1 s (1.0), 2.2–10.1 s (3.9) apart (BL 022A-WA03044X0020-0017M0).
  'birds-black-headed-gonolek-song': song(7, [2.2, 10.1]),
  // Rolls of 0.5–0.9 s, 5.2–13.5 s (7.3) apart (freesound 65883).
  'birds-woodpecker-drumming': song(12, [5.2, 13.5]),
  // Only a fallback: every bird song needs figures of its own (a test checks).
  song: { busiestGap: 6, quietestGap: 90, pattern: 'bouts' },
  'frogs-croak': { busiestGap: 5, quietestGap: 60, pattern: 'runs' },
  'frogs-chirp': { busiestGap: 2.5, quietestGap: 45, pattern: 'runs' },
  'frogs-squeak': { busiestGap: 1.5, quietestGap: 30, pattern: 'runs' },
  'frogs-bellow': { busiestGap: 5, quietestGap: 75, pattern: 'runs' },
  // Rare and long: the shortest gap (0.4 of the average) is longer than the clip, except for thunder, whose rolls
  // may run into each other. Bells, trains and voices keep their pitch.
  'human-countryside-church-bells': { busiestGap: 180, quietestGap: 1200, pitchSpread: 0 },
  'human-countryside-train-passing': { busiestGap: 360, quietestGap: 1500, pitchSpread: 0 },
  'human-countryside-sheep': { busiestGap: 18, quietestGap: 180, pitchSpread: 0.03 },
  'human-countryside-cowbells': { busiestGap: 52, quietestGap: 400, pitchSpread: 0.01 },
  'human-crowd-distant-voices': { busiestGap: 52, quietestGap: 400, pitchSpread: 0.01 },
  // Someone passes now and then: walks last up to about 17 s, and one never overlaps the next.
  ...Object.fromEntries(['gravel', 'snow', 'sand', 'road', 'dry-leaves', 'snapping-sticks'].map((g) => [`human-walking-${g}`, { busiestGap: 44, quietestGap: 420, pitchSpread: 0.02 }])),
  // Gaps are per note, a phrase being 3 to 8: about a phrase every 17 s at the top of the slider and every 48 s near
  // the bottom. Phrases come to rest on A or E, which the scale in the clips (GUITAR in prepare_clips.py) has at these places.
  'human-camping-guitar': { busiestGap: 3.2, quietestGap: 9, pattern: 'phrases', pitchSpread: 0, home: [0, 2, 5, 7, 10, 12] },
  'wind-storm-distant-thunder': { busiestGap: 60, quietestGap: 600 },
  'wind-storm-close-thunder': { busiestGap: 180, quietestGap: 1200 },
  'trees-creaking-wood': { busiestGap: 12, quietestGap: 150 },
  // Each clip is several seconds of small and large drips together; from the middle up they run into each other.
  'water-rain-dripping': { busiestGap: 2.5, quietestGap: 14 },
  'insects-grasshopper': { busiestGap: 6, quietestGap: 75 },
  'insects-bumblebee': { busiestGap: 15, quietestGap: 180 },
};

/** By voice ID first, then by its last word (song, chirp). */
const timingFor = (id: string) => TIMING[id] ?? TIMING[id.split('-').at(-1)!] ?? TIMING.chirp;

/** Voices with approved recordings, written by `scripts/prepare_clips.py`. */
interface Recording {
  files: string[];
  starts: number[];
  source: string;
  /** The recording of each clip, when the voice takes several. */
  sources?: string[];
  credits: Credit[];
  arranged?: boolean;
}

const RECORDINGS: Record<string, Recording> = recordings;

/** What a recorded sound takes from its recordings. The generator goes unused. */
const fromRecording = (r: Recording) => ({
  files: r.files,
  credits: r.credits,
  origin: { file: r.source, starts: r.starts, ...(r.sources && { files: r.sources }) },
  ...(r.arranged && { arranged: true }),
  generator: { kind: 'chirp', baseFreq: 3000 } as CallGenerator,
});

// The recordings of rare events belong to `ACCENTS`.
const recorded: CallSound[] = Object.entries(RECORDINGS).filter(([id]) => VOICES_BY_ID.has(id)).map(
  ([id, r]) => ({ id, category: VOICES_BY_ID.get(id)!.category, type: 'call', timing: timingFor(id), ...fromRecording(r) }),
);

const synthesised = (id: string, generator: CallGenerator): CallSound => ({
  id,
  category: VOICES_BY_ID.get(id)!.category,
  type: 'call',
  timing: timingFor(id),
  files: [],
  credits: [],
  generator,
});

/** Synthesised chirp for bird voices that have no recording yet. */
const birdStandIn = (id: string, baseFreq: number) => synthesised(id, { kind: 'chirp', baseFreq });

export const SOUNDS: Sound[] = [
  {
    id: 'wind-breeze',
    category: 'wind',
    type: 'bed',
    generator: 'wind',
    filter: 'bandpass',
    q: 0.8,
    drift: {
      frequency: { range: [220, 900], seconds: [3, 10], log: true },
      level: { range: [0.3, 1], seconds: [2, 7] },
    },
  },
  {
    id: 'wind-light-breeze',
    category: 'wind',
    type: 'bed',
    generator: 'breeze',
    // The puffs are in the texture.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [3000, 8000], seconds: [5, 13], log: true },
      level: { range: [0.6, 1], seconds: [4, 11] },
    },
  },
  {
    id: 'wind-gusts',
    category: 'wind',
    type: 'bed',
    generator: 'gusts',
    // Wide swings at an uneven pace, from almost nothing to a full gust; mostly low, so the strong ones stand out.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [500, 5000], seconds: [0.8, 7], log: true },
      level: { range: [0.06, 1.5], seconds: [0.7, 8], lean: 1.7 },
    },
  },
  {
    id: 'wind-whistling',
    category: 'wind',
    type: 'bed',
    generator: 'whistle',
    // Narrow enough to ring, like wind through a gap.
    filter: 'bandpass',
    q: 18,
    drift: {
      // Mostly around 500 to 1000 Hz; only now and then right up.
      frequency: { range: [430, 2000], seconds: [2, 8], log: true, lean: 2 },
      level: { range: [0.4, 4], seconds: [2, 6] },
    },
  },
  {
    id: 'wind-howling',
    category: 'wind',
    type: 'bed',
    generator: 'howl',
    // The howl moves in the texture; the filter only opens and closes it a little.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [2500, 6000], seconds: [5, 12], log: true },
      level: { range: [0.55, 1], seconds: [4, 10] },
    },
  },
  {
    id: 'trees-rustling-leaves',
    category: 'trees',
    type: 'bed',
    generator: 'leaves',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [6000, 13000], seconds: [6, 15], log: true },
      level: { range: [0.55, 1], seconds: [3, 9] },
    },
  },
  {
    id: 'trees-deep-canopy',
    category: 'trees',
    type: 'bed',
    generator: 'canopy',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [2500, 7000], seconds: [5, 13], log: true },
      level: { range: [0.55, 1], seconds: [4, 10] },
    },
  },
  {
    id: 'trees-swaying-branches',
    category: 'trees',
    type: 'bed',
    generator: 'branches',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [5000, 11000], seconds: [4, 10], log: true },
      level: { range: [0.65, 1], seconds: [4, 10] },
    },
  },
  {
    id: 'water-running-river',
    category: 'water',
    type: 'bed',
    generator: 'river',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [6500, 13000], seconds: [5, 15], log: true },
      level: { range: [0.8, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'water-running-stream',
    category: 'water',
    type: 'bed',
    generator: 'stream',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [7000, 14000], seconds: [5, 14], log: true },
      level: { range: [0.75, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'water-running-trickle',
    category: 'water',
    type: 'bed',
    generator: 'trickle',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [8000, 15000], seconds: [5, 14], log: true },
      level: { range: [0.75, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'water-running-babbling-brook',
    category: 'water',
    type: 'bed',
    generator: 'brook',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [8000, 15000], seconds: [5, 14], log: true },
      level: { range: [0.75, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'water-shore-lapping-waves',
    category: 'water',
    type: 'bed',
    generator: 'waves',
    // The waves themselves are in the texture.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      // Open: any lower is heard as through a closed door.
      frequency: { range: [8000, 15000], seconds: [6, 15], log: true },
      level: { range: [0.7, 1], seconds: [5, 12] },
    },
  },
  {
    id: 'water-shore-waves-on-rocks',
    category: 'water',
    type: 'bed',
    generator: 'rock-waves',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [5000, 11000], seconds: [6, 15], log: true },
      level: { range: [0.75, 1], seconds: [5, 12] },
    },
  },
  {
    id: 'water-rain-light-rain',
    category: 'water',
    type: 'bed',
    generator: 'rain',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [8000, 15000], seconds: [6, 15], log: true },
      level: { range: [0.65, 1], seconds: [5, 14] },
    },
  },
  {
    id: 'water-rain-rain-on-leaves',
    category: 'water',
    type: 'bed',
    generator: 'rain-leaves',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [8000, 15000], seconds: [6, 15], log: true },
      level: { range: [0.88, 1], seconds: [8, 20] },
    },
  },
  {
    id: 'water-waterfall-waterfall',
    category: 'water',
    type: 'bed',
    generator: 'waterfall',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [7000, 11000], seconds: [8, 20], log: true },
      level: { range: [0.9, 1], seconds: [6, 15] },
    },
  },
  {
    id: 'water-waterfall-cascades',
    category: 'water',
    type: 'bed',
    generator: 'cascades',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [8000, 14000], seconds: [6, 16], log: true },
      level: { range: [0.85, 1], seconds: [5, 14] },
    },
  },
  {
    id: 'human-camping-campfire',
    category: 'human',
    type: 'bed',
    generator: 'fire',
    // The filter mostly breathes: a fire flaring up gets brighter and louder. Never dull: the crackle is crisp.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [10000, 16000], seconds: [4, 12], log: true },
      level: { range: [0.7, 1], seconds: [3, 10] },
    },
    accents: ['human-camping-fire-pops', 'human-camping-fire-logs', 'human-camping-fire-bang'],
  },
  {
    id: 'wind-storm-driving-rain',
    category: 'wind',
    type: 'bed',
    generator: 'driving-rain',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [7000, 14000], seconds: [6, 15], log: true },
      level: { range: [0.6, 1], seconds: [5, 13] },
    },
  },
  {
    id: 'human-camping-rain-on-a-tent',
    category: 'human',
    type: 'bed',
    generator: 'tent',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [7000, 13000], seconds: [6, 15], log: true },
      level: { range: [0.7, 1], seconds: [5, 13] },
    },
  },
  {
    id: 'human-camping-cooking-pot',
    category: 'human',
    type: 'bed',
    generator: 'pot',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [5000, 10000], seconds: [6, 15], log: true },
      level: { range: [0.7, 1], seconds: [5, 13] },
    },
    accents: ['human-camping-pot-lid'],
  },
  {
    id: 'human-city-city-traffic',
    category: 'human',
    type: 'bed',
    generator: 'city',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [2500, 6000], seconds: [6, 15], log: true },
      level: { range: [0.75, 1], seconds: [5, 13] },
    },
    accents: ['human-city-car-passing', 'human-city-motorcycle', 'human-city-tram'],
  },
  {
    id: 'insects-crickets',
    category: 'insects',
    type: 'bed',
    generator: 'crickets',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [12000, 18000], seconds: [6, 15], log: true },
      level: { range: [0.75, 1], seconds: [5, 13] },
    },
  },
  {
    id: 'insects-cicadas',
    category: 'insects',
    type: 'bed',
    generator: 'cicadas',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [12000, 18000], seconds: [6, 15], log: true },
      level: { range: [0.7, 1], seconds: [5, 13] },
    },
  },
  synthesised('water-rain-dripping', { kind: 'drips' }),
  synthesised('human-walking-gravel', { kind: 'steps-gravel' }),
  synthesised('human-walking-snow', { kind: 'steps-snow' }),
  synthesised('human-walking-sand', { kind: 'steps-sand' }),
  synthesised('human-walking-road', { kind: 'steps-road' }),
  synthesised('human-walking-dry-leaves', { kind: 'steps-dry-leaves' }),
  synthesised('human-walking-snapping-sticks', { kind: 'steps-forest' }),
  ...recorded,
  birdStandIn('birds-great-tit-chirp', 4600),
  birdStandIn('birds-chaffinch-chirp', 3000),
];

/** Average seconds between two of a kind; the real gap is 0.4 to 1.6 times that. */
const accent = (id: string, name: string, category: CategoryId, kind: AccentKind, gap: number): AccentSound => ({
  id,
  name,
  category,
  type: 'call',
  timing: { busiestGap: gap, quietestGap: gap },
  files: [],
  credits: [],
  generator: { kind },
});

/** The same, played from real recordings. */
const recordedAccent = (id: string, name: string, category: CategoryId, gap: number, pitchSpread: number): AccentSound => ({
  id,
  name,
  category,
  type: 'call',
  timing: { busiestGap: gap, quietestGap: gap, pitchSpread },
  ...fromRecording(RECORDINGS[id]),
});

/** Too rare for a loop, where they would come back every minute. */
export const ACCENTS: AccentSound[] = [
  accent('human-camping-fire-pops', 'Cascade of pops', 'human', 'fire-pops', 40),
  accent('human-camping-fire-logs', 'Logs shifting', 'human', 'fire-logs', 150),
  // Never two within about two and a half minutes.
  accent('human-camping-fire-bang', 'Bang', 'human', 'fire-bang', 400),
  recordedAccent('human-camping-pot-lid', 'Lid rattling', 'human', 75, 0.02),
  // Real vehicles, near and far, over a hum that has none of its own to pick out.
  recordedAccent('human-city-car-passing', 'Vehicle passing', 'human', 24, 0.04),
  recordedAccent('human-city-motorcycle', 'Motorcycle passing', 'human', 150, 0.03),
  recordedAccent('human-city-tram', 'Tram passing', 'human', 240, 0.01),
];

/** Everything the engine needs to know: the voices and the events of beds. */
export const ENGINE_SOUNDS: Sound[] = [...SOUNDS, ...ACCENTS];

export const PLAYABLE = new Set(SOUNDS.map((s) => s.id));

/** How each playable voice is made, by ID. */
export const MAKING = new Map(SOUNDS.map((s) => [s.id, makingOf(s)]));

/** The ways the given voices are made, in a fixed order (recorded, arranged, synthesised), without repeats. */
export const makingsOf = (ids: Iterable<string>): Making[] => {
  const found = new Set([...ids].map((id) => MAKING.get(id)));
  return (['recorded', 'arranged', 'synthesised'] as const).filter((m) => found.has(m));
};
