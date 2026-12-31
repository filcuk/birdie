// Pieces of real recordings that water, leaves, footsteps, insects, the pot and the fire's wood are arranged from.

export type MaterialName = 'rain-air' | 'leaf-rain-air' | 'leaf-drops' | 'roof-drops' | 'steps-gravel' | 'steps-snow' | 'steps-road' | 'steps-dry-leaves' | 'steps-sand' | 'steps-forest' | 'stick-snaps'
  | 'cricket-chirps' | 'cicada-pulses' | 'tent-air' | 'storm-rain-air'
  | 'leaves-air' | 'leaves-even'
  | 'stream-air' | 'trickle-air' | 'pot-air'
  | 'log-knocks' | 'log-shifts' | 'twig-snaps';

export interface Piece {
  data: Float32Array;
  /** Seconds per hit, for files that hold single hits one after another; 0 for a stretch of texture. */
  slot: number;
}

export type Material = Partial<Record<MaterialName, Piece>>;

/** Which pieces each sound needs, by generator. */
export const NEEDS: Partial<Record<string, MaterialName[]>> = {
  rain: ['rain-air', 'leaf-drops'],
  'rain-leaves': ['leaf-rain-air', 'rain-air', 'leaf-drops'],
  drips: ['roof-drops', 'leaf-drops'],
  'steps-gravel': ['steps-gravel'],
  'steps-snow': ['steps-snow'],
  'steps-road': ['steps-road'],
  'steps-dry-leaves': ['steps-dry-leaves'],
  'steps-sand': ['steps-sand'],
  leaves: ['leaves-air'],
  branches: ['leaves-even'],
  crickets: ['cricket-chirps'],
  cicadas: ['cicada-pulses'],
  tent: ['tent-air'],
  'driving-rain': ['storm-rain-air', 'leaf-drops'],
  'steps-forest': ['steps-forest', 'stick-snaps'],
  stream: ['stream-air'],
  trickle: ['trickle-air'],
  pot: ['pot-air'],
  fire: ['log-knocks', 'twig-snaps'],
  'fire-pops': ['log-knocks', 'twig-snaps'],
  'fire-logs': ['log-knocks', 'log-shifts', 'twig-snaps'],
  'fire-bang': ['log-knocks', 'twig-snaps'],
};

export function piece(material: Material, name: MaterialName): Piece {
  const found = material[name];
  if (!found) throw new Error(`Missing material: ${name}`);
  return found;
}
