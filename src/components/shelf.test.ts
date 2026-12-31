import { describe, expect, it } from 'vitest';
import { firstAt, fronts, reveal, scrollFor, shelf, type Room } from './shelf';

// Cassettes 100 wide, spines 20, gaps 10.
const room = (total: number, width: number): Room => ({ total, width, cassette: 100, spine: 20, gap: 10 });

describe('shelf', () => {
  it('shows every cassette face out when they fit', () => {
    // Four need 430.
    expect(shelf(room(4, 450), 0)).toEqual({ first: 0, count: 4, scroll: false });
  });

  it('folds the rest to spines beside as many as fit', () => {
    // Ten: 3 face out take 300, 7 spines 140, 9 gaps 90 = 530.
    expect(fronts(room(10, 530))).toBe(3);
    expect(fronts(room(10, 610))).toBe(4);
    expect(shelf(room(10, 610), 2)).toEqual({ first: 2, count: 4, scroll: false });
  });

  it('keeps at least three face out, or two in less room, and scrolls the spines then', () => {
    expect(shelf(room(10, 400), 0)).toEqual({ first: 0, count: 3, scroll: true });
    expect(fronts(room(10, 250))).toBe(2);
    expect(fronts(room(10, 150))).toBe(1);
    expect(fronts(room(2, 400))).toBe(2);
    expect(fronts(room(0, 400))).toBe(0);
  });

  it('stops at the end with as many face out', () => {
    expect(shelf(room(10, 530), 9).first).toBe(7);
    expect(shelf(room(10, 530), -1).first).toBe(0);
  });

  it('moves just far enough to bring a cassette face out', () => {
    expect(reveal(room(10, 530), 0, 2).first).toBe(0);
    expect(reveal(room(10, 530), 0, 5).first).toBe(3);
    expect(reveal(room(10, 530), 6, 1).first).toBe(1);
  });
});

describe('scrolling a shelf that is too long', () => {
  // Ten with three face out are 530 wide, so it scrolls by 130.
  const r = room(10, 400);

  it('turns them face out from the first to the last', () => {
    expect(firstAt(r, 0)).toBe(0);
    expect(firstAt(r, 65)).toBe(4);
    expect(firstAt(r, 130)).toBe(7);
    // Bounced past an end.
    expect(firstAt(r, -20)).toBe(0);
    expect(firstAt(r, 150)).toBe(7);
  });

  it('keeps the ones face out in view, but for part of a spine', () => {
    for (let left = 0; left <= 130; left++) {
      const x = firstAt(r, left) * (r.spine + r.gap) - left;
      expect(x).toBeGreaterThanOrEqual(-(r.spine + r.gap) / 2);
      expect(x + 3 * r.cassette + 2 * r.gap).toBeLessThanOrEqual(r.width + (r.spine + r.gap) / 2);
    }
  });

  it('knows where to scroll for each', () => {
    for (let first = 0; first <= 7; first++) expect(firstAt(r, scrollFor(r, first))).toBe(first);
  });

  it('stays put when everything fits', () => {
    expect(firstAt(room(10, 610), 50)).toBe(0);
    expect(scrollFor(room(4, 450), 2)).toBe(0);
  });
});
