import { describe, expect, it } from 'vitest';
import { paperAt, paperX, shade, withAlpha, type Paper } from './visualiser';

describe('chart paper', () => {
  const paper: Paper = { left: 5, right: 395, radius: 40 };
  const steps = Array.from({ length: 101 }, (_, i) => i / 100);

  it('runs from edge to edge, always onwards', () => {
    const xs = steps.map((s) => paperX(paper, s));
    expect(xs[0]).toBeCloseTo(5);
    expect(xs[100]).toBeCloseTo(395);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
  });

  it('is squeezed on the rollers and even in between, the same on both sides', () => {
    const width = (from: number) => paperX(paper, from + 0.01) - paperX(paper, from);
    expect(width(0)).toBeLessThan(width(0.05));
    expect(width(0.05)).toBeLessThan(width(0.5));
    expect(width(0.3)).toBeCloseTo(width(0.6));
    expect(width(0.99)).toBeCloseTo(width(0));
  });

  it('finds the point seen at a position, and the ends beyond the edges', () => {
    for (const s of steps) expect(paperAt(paper, paperX(paper, s))).toBeCloseTo(s, 5);
    expect(paperAt(paper, 0)).toBe(0);
    expect(paperAt(paper, 400)).toBe(1);
  });
});

describe('colours from the stylesheet', () => {
  // The build shortens #ffffff to #fff, so the chart gets either.
  it('takes short hex colours as well as full ones', () => {
    expect(withAlpha('#fff', 0.7)).toBe('#ffffffb3');
    expect(withAlpha('#191919', 0)).toBe('#19191900');
    expect(shade('#f80', 1)).toBe(shade('#ff8800', 1));
  });
});
