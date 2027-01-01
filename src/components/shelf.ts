// The row of mixes, as on a shelf: a run of cassettes faces out and all the
// others stand on their side, as spines, before and after it. At least two or three face out
// (fewer only if not even that fits); if the spines do not fit beside them either, the row
// scrolls, and the cassettes turn with it, under the finger. Kept pure so it can be tested; ModePicker measures the sizes.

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

/** How much wider than its room the row is: how far it is moved from one end to the other. */
export const travel = (r: Room) => Math.max(0, need(r, fronts(r)) - r.width);

/** The last place the run can start. */
const last = (r: Room) => Math.max(0, r.total - fronts(r));

/**
 * How far to scroll to turn one cassette. Just as far as that moves the ones face out: by the one
 * closing beside them, and by the row moving along. So they stay under the finger.
 */
export const step = (r: Room) => (travel(r) ? r.cassette - r.spine + travel(r) / last(r) : 0);

/** How far a row that is too wide scrolls. */
export const reach = (r: Room) => last(r) * step(r);

/**
 * Where the run starts with the row scrolled to `left`; between two, one is closing as another opens.
 * Within a pixel of a whole one counts as there: browsers may come to rest on whole pixels only, and
 * a cassette turned ever so slightly shows at its edges.
 */
export function positionAt(r: Room, left: number): number {
  const by = step(r);
  if (!by) return 0;
  const at = Math.max(0, Math.min(left / by, last(r)));
  const whole = Math.round(at);
  return Math.abs(at - whole) * by <= 1 ? whole : at;
}

/** The first cassette face out with the row scrolled to `left`. */
export const firstAt = (r: Room, left: number) => Math.round(positionAt(r, left));

/** Where to scroll the row for the run to start at `first`. */
export const scrollFor = (r: Room, first: number) => Math.max(0, Math.min(first, last(r))) * step(r);

/**
 * How far the row is moved to the left with the run at `position`: from one end to the other as the run
 * goes from the first to the last. It is as wide whichever ones face out, so that keeps the run in view.
 */
export const offsetAt = (r: Room, position: number) => (last(r) ? (travel(r) * position) / last(r) : 0);

/** How far cassette `i` is turned with the run at `position`: 0 on its side, 1 face out. */
export function facing(r: Room, position: number, i: number): number {
  const first = Math.floor(position);
  const end = first + fronts(r);
  if (i === first) return 1 - (position - first);
  if (i === end) return position - first;
  return i > first && i < end ? 1 : 0;
}
