import { describe, expect, it } from 'vitest';
import { facing, firstAt, fronts, offsetAt, positionAt, reach, reveal, scrollFor, shelf, step, type Room } from './shelf';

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
  // Ten with three face out are 530 wide, 130 more than there is room for, and take seven steps.
  const r = room(10, 400);
  const by = step(r);
  /** Where cassette `i` is seen with the row scrolled to `left`. */
  const seen = (left: number, i: number) => {
    const at = positionAt(r, left);
    let x = -offsetAt(r, at);
    for (let j = 0; j < i; j++) x += r.spine + (r.cassette - r.spine) * facing(r, at, j) + r.gap;
    return x;
  };

  it('turns one for each step, from the first to the last', () => {
    expect(by).toBeCloseTo(80 + 130 / 7);
    expect(reach(r)).toBeCloseTo(7 * by);
    for (let n = 0; n <= 7; n++) expect(positionAt(r, n * by)).toBeCloseTo(n);
    expect(firstAt(r, 0.4 * by)).toBe(0);
    expect(firstAt(r, 0.6 * by)).toBe(1);
    // Bounced past an end.
    expect(firstAt(r, -20)).toBe(0);
    expect(firstAt(r, reach(r) + 20)).toBe(7);
  });

  it('rests on a whole one where the browser scrolls by whole pixels', () => {
    for (let n = 0; n <= 7; n++) {
      expect(positionAt(r, Math.floor(n * by))).toBe(n);
      expect(positionAt(r, Math.ceil(n * by))).toBe(n);
    }
    expect(positionAt(r, by + 3)).toBeGreaterThan(1);
  });

  it('closes one as far as it opens another, so the row stays as wide', () => {
    for (let at = 0; at <= 7; at += 0.25) {
      const turned = Array.from({ length: r.total }, (_, i) => facing(r, at, i));
      expect(turned.reduce((a, b) => a + b)).toBeCloseTo(3);
      expect(turned.every((f) => f >= 0 && f <= 1)).toBe(true);
    }
    expect(facing(r, 2.25, 2)).toBe(0.75);
    expect(facing(r, 2.25, 5)).toBe(0.25);
  });

  it('moves the ones face out just as far as it scrolls', () => {
    for (let n = 0; n < 7; n++) {
      for (const part of [0.25, 0.5, 1]) {
        for (const i of [n + 1, n + 2]) expect(seen(n * by, i) - seen((n + part) * by, i)).toBeCloseTo(part * by);
      }
    }
  });

  it('keeps the run in view wherever it rests', () => {
    for (let n = 0; n <= 7; n++) {
      expect(seen(n * by, n)).toBeGreaterThanOrEqual(-1e-6);
      expect(seen(n * by, n + 2) + r.cassette).toBeLessThanOrEqual(r.width + 1e-6);
    }
  });

  it('knows where to scroll for each', () => {
    for (let first = 0; first <= 7; first++) expect(firstAt(r, scrollFor(r, first))).toBe(first);
  });

  it('stays put when everything fits', () => {
    expect(firstAt(room(10, 610), 50)).toBe(0);
    expect(reach(room(10, 610))).toBe(0);
    expect(scrollFor(room(4, 450), 2)).toBe(0);
  });
});
