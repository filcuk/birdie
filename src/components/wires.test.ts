import { describe, expect, it } from 'vitest';
import { cable, RIM, sag, split } from './wires';

const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);

describe('cable', () => {
  // Lead above, follower below, in one column.
  const lead = { left: 0, top: 0, right: 300, bottom: 100 };
  const follow = { left: 0, top: 110, right: 300, bottom: 260 };
  const { front, back } = cable({ x: 200, y: 40 }, lead, { x: 30, y: 230 }, follow);

  it('sags below the lower card', () => {
    const v = nums(front);
    expect([v[0], v[1], v[14], v[15]]).toEqual([200, 40, 30, 230]);
    // The lowest point of the part behind.
    const [, y0, , c1y, , c2y, , y3] = nums(back);
    const y = (t: number) => (1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * c1y + 3 * (1 - t) * t ** 2 * c2y + t ** 3 * y3;
    expect(Math.max(...Array.from({ length: 101 }, (_, i) => y(i / 100)))).toBeGreaterThan(follow.bottom);
  });

  it('is in front only until it clears each jack\'s own card and its shadow', () => {
    const parts = front.split(' M').length;
    expect(parts).toBe(2);
    const v = nums(front);
    // The first part ends below the lead card's lower edge, the second starts below the follower's.
    expect(v[7]).toBeCloseTo(lead.bottom + RIM.bottom, 0);
    expect(v[9]).toBeCloseTo(follow.bottom + RIM.bottom, 0);
  });

  it('goes on behind the cards exactly where the front parts end', () => {
    const f = nums(front);
    const b = nums(back);
    expect(b.slice(0, 2)).toEqual(f.slice(6, 8));
    expect(b.slice(6)).toEqual(f.slice(8, 10));
  });
});

describe('cable to a lead far below', () => {
  const lead = { left: 0, top: 900, right: 300, bottom: 1040 };
  const follow = { left: 0, top: 0, right: 300, bottom: 100 };

  it.each([
    ['straight below', 30, 30],
    ['across the card', 270, 30],
  ])('comes up from under it, not down over its header: %s', (_, x, leadX) => {
    const { front, back } = cable({ x, y: 80 }, follow, { x: leadX, y: 950 }, lead);
    const f = nums(front);
    expect(f[7]).toBeCloseTo(follow.bottom + RIM.bottom, 0);
    expect(f[9]).toBeCloseTo(lead.bottom + RIM.bottom, 0);
    const [, y0, , c1y, , c2y, , y3] = nums(back);
    const y = (t: number) => (1 - t) ** 3 * y0 + 3 * (1 - t) ** 2 * t * c1y + 3 * (1 - t) * t ** 2 * c2y + t ** 3 * y3;
    const low = Math.max(...Array.from({ length: 1001 }, (_, i) => y(i / 1000)));
    expect(low).toBeCloseTo(lead.bottom + sag(Math.abs(x - leadX)), 0);
  });

  it('is the same from either end', () => {
    const down = nums(cable({ x: 30, y: 80 }, follow, { x: 200, y: 950 }, lead).front);
    const up = nums(cable({ x: 200, y: 950 }, lead, { x: 30, y: 80 }, follow).front);
    expect(up[7]).toBeCloseTo(down[9], 1);
    expect(up[9]).toBeCloseTo(down[7], 1);
  });
});

describe('split', () => {
  it('meets at the cut', () => {
    const [a, b] = split([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }], 0.5);
    expect(a[3]).toEqual(b[0]);
    expect(a[3]).toEqual({ x: 5, y: 7.5 });
  });
});
