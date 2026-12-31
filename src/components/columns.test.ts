import { describe, expect, it } from 'vitest';
import { columnsFor, dropIndex, packColumns, placeCards, type Stack } from './columns';

const card = (category: string, span = 20): Stack => ({ span, category });

describe('packColumns', () => {
  it('stacks everything in one column', () => {
    expect(packColumns([card('wind'), card('water', 30)], 1)).toEqual([
      { column: 1, row: 1 },
      { column: 1, row: 21 },
    ]);
  });

  it('reads down each column, keeping the order', () => {
    const places = packColumns([card('a'), card('b'), card('c'), card('d')], 2);
    expect(places.map((p) => p.column)).toEqual([1, 1, 2, 2]);
    expect(places.map((p) => p.row)).toEqual([1, 21, 1, 21]);
  });

  it('keeps a category in one column when the heights allow', () => {
    // Two and two (48 and 36 rows) would split the birds; one and three (30 and 54) keeps them together.
    const items = [card('wind', 30), card('birds', 18), card('birds', 18), card('birds', 18)];
    expect(packColumns(items, 2).map((p) => p.column)).toEqual([1, 2, 2, 2]);
  });

  it('splits a category when keeping it whole would be far too tall', () => {
    const items = Array.from({ length: 6 }, () => card('birds'));
    expect(packColumns(items, 2).map((p) => p.column)).toEqual([1, 1, 1, 2, 2, 2]);
  });

  it('balances the columns', () => {
    const items = [card('a', 40), card('b', 10), card('c', 10), card('d', 10), card('e', 10)];
    expect(packColumns(items, 2).map((p) => p.column)).toEqual([1, 2, 2, 2, 2]);
  });

  it('uses no more columns than there are cards', () => {
    expect(packColumns([card('a')], 3)).toEqual([{ column: 1, row: 1 }]);
    expect(packColumns([], 3)).toEqual([]);
  });
});

describe('placeCards', () => {
  const at = (column: number, columns = 2, span = 20) => ({ ...card('birds', span), column, columns });

  it('keeps cards where they were put, however uneven', () => {
    expect(placeCards([at(1), at(1), at(1), at(2)], 2)).toEqual([
      { column: 1, row: 1 },
      { column: 1, row: 21 },
      { column: 1, row: 41 },
      { column: 2, row: 1 },
    ]);
  });

  it('can leave a column empty', () => {
    expect(placeCards([at(1, 3), at(3, 3)], 3).map((p) => p.column)).toEqual([1, 3]);
  });

  it('places them by itself with another number of columns', () => {
    const items = [at(1, 3), at(1, 3), at(1, 3), at(1, 3)];
    expect(placeCards(items, 2)).toEqual(packColumns(items, 2));
    expect(placeCards(items, 1)).toEqual(packColumns(items, 1));
  });

  it('puts a card added since below the shortest column', () => {
    expect(placeCards([card('wind'), at(1), at(1), at(2)], 2)[0]).toEqual({ column: 2, row: 21 });
  });
});

describe('dropIndex', () => {
  it('goes past a card once beyond its middle', () => {
    expect(dropIndex([20, 40], 0)).toBe(0);
    expect(dropIndex([20, 40], 9)).toBe(0);
    expect(dropIndex([20, 40], 10)).toBe(1);
    expect(dropIndex([20, 40], 39)).toBe(1);
    expect(dropIndex([20, 40], 40)).toBe(2);
    expect(dropIndex([], 100)).toBe(0);
  });
});

describe('columnsFor', () => {
  it('fits as many columns as the width allows, at least one', () => {
    expect(columnsFor(320, 312, 8)).toBe(1);
    expect(columnsFor(632, 312, 8)).toBe(2);
    expect(columnsFor(631, 312, 8)).toBe(1);
    expect(columnsFor(1100, 312, 8)).toBe(3);
    expect(columnsFor(0, 312, 8)).toBe(1);
  });
});
