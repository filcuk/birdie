// The shape of a follow cable (FollowWires): one smooth sag from dot to dot, and the part of
// it in front of the cards, from each jack until it clears that jack's own card and its shadow.

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far a card's side and shadow reach beyond it (`.group` in GroupCard), in pixels. They would cover a cable that went behind any sooner. */
export const RIM = { side: 2, bottom: 6 };

/** How far a cable reaching `across` pixels sideways hangs below the lower card: clear of its shadow, and never down behind the timeline, which starts some 26 pixels below the last card. */
export const sag = (across: number) => Math.min(22, 12 + across * 0.04);

type Cubic = [Point, Point, Point, Point];

const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The point at `t` and the curve cut there into two (de Casteljau). */
export function split([p0, p1, p2, p3]: Cubic, t: number): [Cubic, Cubic] {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  const d = lerp(a, b, t);
  const e = lerp(b, c, t);
  const f = lerp(d, e, t);
  return [
    [p0, a, d, f],
    [f, e, c, p3],
  ];
}

const at = (curve: Cubic, t: number) => split(curve, t)[0][3];
const inside = (p: Point, box: Box) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;

/** The first `t` from `from` towards `to` at which the curve is outside `box` (`to` if it never is). */
function leaves(curve: Cubic, box: Box, from: number, to: number): number {
  const steps = 64;
  let inT = from;
  for (let i = 1; i <= steps; i++) {
    const t = from + ((to - from) * i) / steps;
    if (!inside(at(curve, t), box)) {
      // Narrow it down between the last point inside and this one.
      let lo = inT;
      let hi = t;
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) / 2;
        if (inside(at(curve, mid), box)) lo = mid;
        else hi = mid;
      }
      return hi;
    }
    inT = t;
  }
  return to;
}

const path = ([p0, p1, p2, p3]: Cubic) =>
  `M${p0.x.toFixed(2)},${p0.y.toFixed(2)} C${p1.x.toFixed(2)},${p1.y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)} ${p3.x.toFixed(2)},${p3.y.toFixed(2)}`;

/** The lowest point (largest y) of a curve between heights `a` and `b` with both control points at `pull`, below them. */
function lowest(a: number, b: number, pull: number): number {
  // The slope is 3(pull - a)(1 - t)^2 - 3(pull - b)t^2, zero at this t.
  const u = Math.sqrt(pull - a);
  const v = Math.sqrt(pull - b);
  const t = u / (u + v);
  return pull - (pull - a) * (1 - t) ** 3 - (pull - b) * t ** 3;
}

/**
 * How low the control points must be for the curve to reach down to `low`. Between level ends it gets three
 * quarters of the way to them; the higher one end is above the other, the less of a dip is left below the lower one.
 */
function pullFor(a: number, b: number, low: number): number {
  let near = low;
  let far = low + (low - Math.min(a, b));
  for (let i = 0; i < 40; i++) {
    const mid = (near + far) / 2;
    if (lowest(a, b, mid) < low) near = mid;
    else far = mid;
  }
  return far;
}

/**
 * A cable from jack `a` on card `aCard` to jack `b` on card `bCard`. It leaves and reaches each
 * jack hanging straight down and sags below the lower card, lower the further it reaches.
 * `front` is the stretch from each jack to where it first clears its own card and the shadow
 * under it, `back` the rest (drawn under the cards). They meet without overlapping, as they are
 * see-through and would show a darker spot.
 */
export function cable(a: Point, aCard: Box, b: Point, bCard: Box): { front: string; back: string } {
  const low = Math.max(aCard.bottom, bCard.bottom) + sag(Math.abs(b.x - a.x));
  const pull = pullFor(a.y, b.y, low);
  const curve: Cubic = [a, { x: a.x, y: pull }, { x: b.x, y: pull }, b];
  const rim = (card: Box): Box => ({
    left: card.left - RIM.side,
    top: card.top,
    right: card.right + RIM.side,
    bottom: card.bottom + RIM.bottom,
  });
  const tA = leaves(curve, rim(aCard), 0, 1);
  const tB = leaves(curve, rim(bCard), 1, 0);
  const front = [split(curve, tA)[0], split(curve, tB)[1]].map(path).join(' ');
  return { front, back: tA < tB ? path(split(split(curve, tB)[0], tA / tB)[1]) : '' };
}
