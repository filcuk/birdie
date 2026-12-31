import { describe, expect, it } from 'vitest';
import { fronts, reveal, shelf, type Room } from './shelf';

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
