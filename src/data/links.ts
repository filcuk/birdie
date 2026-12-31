// Sounds that can react to another one: gusts make the leaves rustle. The
// leader's level drives the follower. On by default; the user can switch it off per group.

export interface Link {
  /** Voices it can follow; the first one that is on in the mix leads. */
  leaders: string[];
  /** Seconds the follower trails behind its leader. */
  lag: number;
  /** For beds: level range while following, wider than the bed's own drift so lulls are heard. */
  level?: [number, number];
}

/** By follower voice ID. A leader must be a bed and must not follow anything itself. */
export const LINKS: Record<string, Link> = {
  'trees-rustling-leaves': { leaders: ['wind-gusts'], lag: 0.4, level: [0.15, 1.2] },
  'trees-deep-canopy': { leaders: ['wind-gusts'], lag: 0.6, level: [0.2, 1.2] },
  'trees-swaying-branches': { leaders: ['wind-gusts'], lag: 0.8, level: [0.2, 1.2] },
  'trees-creaking-wood': { leaders: ['wind-gusts'], lag: 1 },
  'wind-storm-driving-rain': { leaders: ['wind-gusts'], lag: 0.5, level: [0.35, 1.2] },
  'water-rain-dripping': { leaders: ['water-rain-light-rain', 'water-rain-rain-on-leaves'], lag: 3 },
};
