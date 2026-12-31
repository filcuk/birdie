import { describe, expect, it } from 'vitest';
import { trimToFit } from './writing';

const upTo = (n: number) => (text: string) => text.length <= n;

describe('trimToFit', () => {
  it('leaves a text that fits alone', () => {
    expect(trimToFit('Garden', 6, 'Garde', upTo(6))).toEqual({ value: 'Garden', caret: 6 });
  });

  it('takes back a letter typed at the end or in the middle', () => {
    expect(trimToFit('Gardens', 7, 'Garden', upTo(6))).toEqual({ value: 'Garden', caret: 6 });
    expect(trimToFit('Gaxrden', 3, 'Garden', upTo(6))).toEqual({ value: 'Garden', caret: 2 });
  });

  it('keeps as much of a pasted text as fits', () => {
    expect(trimToFit('Rain in the garden', 18, '', upTo(7))).toEqual({ value: 'Rain in', caret: 7 });
  });

  it('lets a text that was too long be shortened, but not grow', () => {
    expect(trimToFit('A long nam', 10, 'A long name', upTo(6))).toEqual({ value: 'A long nam', caret: 10 });
    expect(trimToFit('A long names', 12, 'A long name', upTo(6))).toEqual({ value: 'A long name', caret: 11 });
  });

  it('never leaves half a character', () => {
    expect(trimToFit('Cat🐈', 5, 'Cat', upTo(4))).toEqual({ value: 'Cat', caret: 3 });
  });
});
