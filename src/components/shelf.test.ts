import { describe, expect, it } from 'vitest';
import { positions, reveal, shelf, type Room } from './shelf';

// Cassettes 100 wide, spines 20, gaps 10: four cassettes need 430.
const room = (total: number, width = 450): Room => ({ total, width, cassette: 100, spine: 20, gap: 10 });

describe('shelf', () => {
  it('shows every cassette when they fit, with no spines', () => {
    expect(shelf(room(4), 0)).toEqual({ first: 0, count: 4, left: false, right: false });
  });

  it('keeps room for the spine of the next one', () => {
    // 450 - 30 for the spine leaves room for three.
    expect(shelf(room(9), 0)).toEqual({ first: 0, count: 3, left: false, right: true });
  });

  it('has spines at both ends in the middle', () => {
    expect(shelf(room(9), 3)).toEqual({ first: 3, count: 3, left: true, right: true });
  });

  it('fills the shelf at the end instead of leaving a gap', () => {
    // From 7 only two would show; with a spine on the left there is room for three (420).
    expect(shelf(room(9), 7)).toEqual({ first: 6, count: 3, left: true, right: false });
    expect(shelf(room(9), 99).first).toBe(6);
    expect(shelf(room(9), -2).first).toBe(0);
  });

  it('always shows one, even in too little room', () => {
    expect(shelf(room(5, 60), 2).count).toBe(1);
  });

  it('moves just far enough to show a cassette', () => {
    expect(reveal(room(9), 0, 2).first).toBe(0);
    expect(reveal(room(9), 0, 4)).toMatchObject({ first: 2, count: 3 });
    expect(reveal(room(9), 5, 1).first).toBe(1);
  });

  it('places the cassettes after the left spine, and the right spine after them', () => {
    expect(positions(room(9), shelf(room(9), 3))).toEqual({ shift: 30 - 330, right: 360 });
    expect(positions(room(9), shelf(room(9), 0))).toEqual({ shift: 0, right: 330 });
  });
});
