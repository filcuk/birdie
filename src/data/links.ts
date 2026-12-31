// Sounds that can react to another one. On by default; the user can switch it off per group.
// - Swells: gusts make the leaves rustle. The leading bed's level drives the follower.
// - Hush: tawny owls call far less while it rains.
// - Startle: someone walking past, or a bang from the campfire, silences the birds and frogs near by, and may be
//   given an alarm call.
// Each reaction of an animal needs a source.

export interface Link {
  /** Voices it can follow; the first one that is on in the mix leads. A startled voice minds all of them. */
  leaders: string[];
  /** Seconds the follower trails behind its leader. */
  lag: number;
  /** For beds: level range while following, wider than the bed's own drift so lulls are heard. */
  level?: [number, number];
  /** Hush: the share of its calls a voice keeps while the leading bed plays. */
  keep?: number;
  /** Startle: what a passing walker or a bang does to the voice: `silence`, or `alarm` for a voice that is an alarm call. */
  startle?: 'silence' | 'alarm';
}

/**
 * Pairs calling on two dry nights: 82 % and 86 %; on two rainy ones: 14 % and 5 % (22 pairs, Lengagne & Slater 2002,
 * Proc. R. Soc. Lond. B 269: 2121–2125). Soft rain already does it, and above 0.3 mm in ten minutes hardly any is
 * heard (Zuberogoitia et al. 2019, Ibis).
 */
const OWLS_IN_RAIN = 0.11;

/** Paths where few people pass. Birds along busy streets are used to them, so the road is left out, and the beach has other birds. */
const WALKERS = ['human-walking-gravel', 'human-walking-dry-leaves', 'human-walking-snapping-sticks', 'human-walking-snow'];

/**
 * Beds that startle only with one of their rare events (`ACCENTS`), by voice. Bangs do disturb birds: fireworks send
 * them up, songbirds too, and the effect outlasts the noise (Hoekstra et al. 2024, Front. Ecol. Environ.). For frogs the
 * evidence is mixed: a túngara chorus falls silent at the first sign of danger (Dapper et al. 2011, Biotropica 43: 380),
 * while three other species called on through bursts of noise (Animals 2022, 12: 3537).
 */
export const BANGS: Record<string, string> = { 'human-camping-campfire': 'human-camping-fire-bang' };

const STARTLING = [...WALKERS, ...Object.keys(BANGS)];

/** Woodland and garden birds that sing within earshot of a path, and frogs, which mostly fall silent as people arrive (TRCA wetland amphibian monitoring protocol, 2016). */
const SHY = [
  ...['blackbird', 'robin', 'great-tit', 'chaffinch', 'wren', 'mistle-thrush', 'song-thrush', 'black-redstart', 'chiffchaff', 'marsh-warbler'].map((b) => `birds-${b}-song`),
  'birds-great-tit-chirp',
  'birds-chaffinch-chirp',
  'frogs-croak',
  'frogs-chirp',
  'frogs-squeak',
  'frogs-bellow',
];

/** Real alarm calls these species give at a threat on the ground: the robin's and wren's ticking and the blackbird's 'pook' and rattle. */
const ALARMS = ['birds-robin-chirp', 'birds-blackbird-chirp', 'birds-wren-chirp'];

/** By follower voice ID. A leader must not follow anything itself. */
export const LINKS: Record<string, Link> = {
  'trees-rustling-leaves': { leaders: ['wind-gusts'], lag: 0.4, level: [0.15, 1.2] },
  'trees-deep-canopy': { leaders: ['wind-gusts'], lag: 0.6, level: [0.2, 1.2] },
  'trees-swaying-branches': { leaders: ['wind-gusts'], lag: 0.8, level: [0.2, 1.2] },
  'trees-creaking-wood': { leaders: ['wind-gusts'], lag: 1 },
  'wind-storm-driving-rain': { leaders: ['wind-gusts'], lag: 0.5, level: [0.35, 1.2] },
  'water-rain-dripping': { leaders: ['water-rain-light-rain', 'water-rain-rain-on-leaves'], lag: 3 },
  'birds-tawny-owl-call': {
    leaders: ['water-rain-light-rain', 'water-rain-rain-on-leaves', 'human-camping-rain-on-a-tent', 'wind-storm-driving-rain'],
    lag: 0,
    keep: OWLS_IN_RAIN,
  },
  ...Object.fromEntries(SHY.map((voice) => [voice, { leaders: STARTLING, lag: 0, startle: 'silence' as const }])),
  ...Object.fromEntries(ALARMS.map((voice) => [voice, { leaders: STARTLING, lag: 0, startle: 'alarm' as const }])),
};
