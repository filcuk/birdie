// The shape of a follow cable (FollowWires): one smooth sag from jack to jack, and the part of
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

/**
 * A cable from jack `a` on card `aCard` to jack `b` on card `bCard`. It leaves and reaches each
 * jack hanging straight down and sags below the lower card, lower the further it reaches.
 * `front` is the stretch from each jack to where it first clears its own card and the shadow
 * under it, `back` the rest (drawn under the cards). They meet without overlapping, as they are
 * see-through and would show a darker spot.
 */
export function cable(a: Point, aCard: Box, b: Point, bCard: Box): { front: string; back: string } {
  const low = Math.max(aCard.bottom, bCard.bottom) + 18 + Math.abs(b.x - a.x) * 0.08;
  // Control points this far below the lowest point the curve should reach, as a cubic only
  // gets three quarters of the way to them.
  const pull = (low - Math.max(a.y, b.y)) / 0.75;
  const curve: Cubic = [a, { x: a.x, y: Math.max(a.y, b.y) + pull }, { x: b.x, y: Math.max(a.y, b.y) + pull }, b];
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
