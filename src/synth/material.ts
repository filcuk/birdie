// Pieces of real recordings that the synthesised rain is arranged from.

export type MaterialName = 'rain-air' | 'leaf-rain-air' | 'leaf-drops' | 'roof-drops';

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
};

export function piece(material: Material, name: MaterialName): Piece {
  const found = material[name];
  if (!found) throw new Error(`Missing material: ${name}`);
  return found;
}
