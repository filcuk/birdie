// The row of mixes with a mouse, as on a shelf: whole cassettes face out, and where there
// are more, the spine of the next one stands at that end. Kept pure so it can be tested;
// ModePicker measures the sizes.

export interface Room {
  /** Number of cassettes. */
  total: number;
  /** Width the row has. */
  width: number;
  /** A cassette's width. */
  cassette: number;
  /** A spine's width. */
  spine: number;
  /** Space between any two. */
  gap: number;
}

export interface Shelf {
  /** The first cassette face out. */
  first: number;
  /** How many are face out. */
  count: number;
  /** Whether a spine stands at that end. */
  left: boolean;
  right: boolean;
}

/** How many whole cassettes fit in `space`. */
const fit = (r: Room, space: number) => Math.max(0, Math.floor((space + r.gap) / (r.cassette + r.gap)));

/** The cassettes face out from `first` on, moved back if there is room left at the end. */
export function shelf(r: Room, first: number): Shelf {
  const spine = r.spine + r.gap;
  let f = Math.max(0, Math.min(Math.round(first), r.total - 1));
  // Never leave room at the end that cassettes before could fill.
  while (f > 0 && r.total - (f - 1) <= fit(r, r.width - (f - 1 > 0 ? spine : 0))) f--;
  const left = f > 0;
  const space = r.width - (left ? spine : 0);
  if (r.total - f <= fit(r, space)) return { first: f, count: Math.max(0, r.total - f), left, right: false };
  return { first: f, count: Math.max(1, fit(r, space - spine)), left, right: true };
}

/** The shelf moved just far enough that cassette `i` is face out. */
export function reveal(r: Room, first: number, i: number): Shelf {
  const now = shelf(r, first);
  if (i >= now.first && i < now.first + now.count) return now;
  if (i < now.first) return shelf(r, i);
  for (let f = now.first + 1; f <= i; f++) {
    const s = shelf(r, f);
    if (i < s.first + s.count) return s;
  }
  return shelf(r, i);
}

/** How far the cassettes are moved, and where the spine on the right stands. */
export function positions(r: Room, s: Shelf): { shift: number; right: number } {
  const start = s.left ? r.spine + r.gap : 0;
  return { shift: start - s.first * (r.cassette + r.gap), right: start + s.count * (r.cassette + r.gap) };
}
