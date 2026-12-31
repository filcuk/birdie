// The row of mixes, as on a shelf: a run of cassettes faces out and all the
// others stand on their side, as spines, before and after it. At least two or three face out
// (fewer only if not even that fits); if the spines do not fit beside them either, the row
// scrolls, and the cassettes turn to face out as they come past. Kept pure so it can be tested; ModePicker measures the sizes.

export interface Room {
  /** Number of cassettes. */
  total: number;
  /** Width the row has. */
  width: number;
  /** A cassette's width, face out. */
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
  /** Whether the row is wider than the room, so it scrolls. */
  scroll: boolean;
}

/** Width of the row with `count` cassettes face out. */
const need = (r: Room, count: number) =>
  count * r.cassette + (r.total - count) * r.spine + Math.max(0, r.total - 1) * r.gap;

/** How many face out: as many as fit beside the spines of the rest, but at least two or three. */
export function fronts(r: Room): number {
  if (r.total <= 0) return 0;
  const alone = (n: number) => n * r.cassette + (n - 1) * r.gap <= r.width;
  const least = Math.min(r.total, alone(3) ? 3 : alone(2) ? 2 : 1);
  const fit = Math.floor((r.width - r.total * r.spine - (r.total - 1) * r.gap) / (r.cassette - r.spine));
  return Math.min(r.total, Math.max(least, fit));
}

/** The shelf with the cassettes face out from `first` on, moved back to keep as many face out. */
export function shelf(r: Room, first: number): Shelf {
  const count = fronts(r);
  const most = Math.max(0, r.total - count);
  return { first: Math.max(0, Math.min(Math.round(first), most)), count, scroll: need(r, count) > r.width + 0.5 };
}

/** The shelf moved just far enough that cassette `i` faces out. */
export function reveal(r: Room, first: number, i: number): Shelf {
  const now = shelf(r, first);
  if (i < now.first) return shelf(r, i);
  if (i >= now.first + now.count) return shelf(r, i - now.count + 1);
  return now;
}

/** How far a row that is too wide scrolls. */
export const travel = (r: Room) => Math.max(0, need(r, fronts(r)) - r.width);

/**
 * The first cassette face out with the row scrolled to `left`. The run goes from one end of the row to the other
 * just as the scrolling does. The row is as wide whichever ones face out, so that keeps the run in view all the way.
 */
export function firstAt(r: Room, left: number): number {
  const far = travel(r);
  return far ? Math.round(Math.max(0, Math.min(1, left / far)) * (r.total - fronts(r))) : 0;
}

/** Where to scroll the row for the run to start at `first`. */
export function scrollFor(r: Room, first: number): number {
  const most = r.total - fronts(r);
  return most > 0 ? (travel(r) * Math.max(0, Math.min(first, most))) / most : 0;
}
