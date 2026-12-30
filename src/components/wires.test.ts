import { describe, expect, it } from 'vitest';
import { cable, split } from './wires';

const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);

describe('cable', () => {
  // Lead above, follower below, in one column.
  const lead = { left: 0, top: 0, right: 300, bottom: 100 };
  const follow = { left: 0, top: 110, right: 300, bottom: 260 };
  const { front, back } = cable({ x: 200, y: 40 }, lead, { x: 30, y: 230 }, follow);

  it('sags below the lower card', () => {
    const [x0, y0, , c1y, , c2y, x3, y3] = nums(back);
    expect([x0, y0, x3, y3]).toEqual([200, 40, 30, 230]);
    // The lowest point of the curve, three quarters of the way to the controls.
    expect(0.25 * Math.max(y0, y3) + 0.75 * Math.min(c1y, c2y)).toBeGreaterThan(follow.bottom);
  });

  it('is in front only until it leaves each jack\'s own card', () => {
    const parts = front.split(' M').length;
    expect(parts).toBe(2);
    const v = nums(front);
    // The first part ends at the lead card's lower edge, the second starts at the follower's.
    expect(v[7]).toBeCloseTo(lead.bottom, 0);
    expect(v[9]).toBeCloseTo(follow.bottom, 0);
  });
});

describe('split', () => {
  it('meets at the cut', () => {
    const [a, b] = split([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }], 0.5);
    expect(a[3]).toEqual(b[0]);
    expect(a[3]).toEqual({ x: 5, y: 7.5 });
  });
});
