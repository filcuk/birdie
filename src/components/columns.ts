// Where the group cards go when there is room for several columns. Cards are read down
// each column, then on in the next, so groups next to each other in the list stay next to
// each other on screen. The list is cut into one run per column, as even as it can be,
// and a cut inside a category costs a little height, so a category stays together when
// the columns allow it. Once cards have been put in columns by hand (Manage), they stay there
// whenever there are as many columns as then.

export interface Stack {
  /** Grid rows the card spans (see `rowSpan` in GroupCard). */
  span: number;
  /** Category of its group; cuts between two of the same one are avoided. */
  category: string;
}

export interface Place {
  /** 1-based grid column. */
  column: number;
  /** 1-based grid row the card starts on. */
  row: number;
}

export interface Placed extends Stack {
  /** 1-based column it was put in by hand, and how many columns there were then. */
  column?: number;
  columns?: number;
}

/** How many columns at least `min` pixels wide, `gap` apart, fit in `width`; at least one. */
export function columnsFor(width: number, min: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (min + gap)));
}

/** How much taller a column may get to keep a category together, as a share of an average card. */
const SPLIT_COST = 0.5;

/** Places cards in `columns` columns, keeping their order down each column. */
export function packColumns(items: readonly Stack[], columns: number): Place[] {
  const n = items.length;
  const k = Math.max(1, Math.min(Math.floor(columns), n));
  if (n === 0) return [];
  const sums = [0];
  for (const it of items) sums.push(sums[sums.length - 1] + it.span);
  const height = (from: number, to: number) => sums[to] - sums[from];
  const penalty = (SPLIT_COST * sums[n]) / n;

  let best: number[] = [];
  let bestCost = Infinity;
  let bestSpread = Infinity;
  // Cards come in tens, columns in ones or a few, so every set of cuts can be tried.
  const cuts: number[] = [];
  const tryFrom = (start: number, left: number) => {
    if (left === 0) {
      const edges = [0, ...cuts, n];
      let tallest = 0;
      let spread = 0;
      let splits = 0;
      for (let c = 0; c + 1 < edges.length; c++) {
        const h = height(edges[c], edges[c + 1]);
        tallest = Math.max(tallest, h);
        spread += h * h;
      }
      for (const cut of cuts) if (items[cut - 1].category === items[cut].category) splits++;
      const cost = tallest + splits * penalty;
      if (cost < bestCost || (cost === bestCost && spread < bestSpread)) {
        bestCost = cost;
        bestSpread = spread;
        best = [...cuts];
      }
      return;
    }
    // Every column gets at least one card.
    for (let cut = start + 1; cut <= n - left; cut++) {
      cuts.push(cut);
      tryFrom(cut, left - 1);
      cuts.pop();
    }
  };
  tryFrom(0, k - 1);

  const out: Place[] = [];
  const edges = [0, ...best, n];
  for (let c = 0; c + 1 < edges.length; c++) {
    let row = 1;
    for (let i = edges[c]; i < edges[c + 1]; i++) {
      out.push({ column: c + 1, row });
      row += items[i].span;
    }
  }
  return out;
}

/**
 * Places cards where they were put by hand, or with `packColumns` if that was never done
 * with this many columns. Cards added since go below the shortest column.
 */
export function placeCards(items: readonly Placed[], columns: number): Place[] {
  const byHand = (it: Placed) => it.columns === columns && !!it.column && it.column <= columns;
  if (columns < 2 || !items.some(byHand)) return packColumns(items, columns);
  const next: number[] = Array.from({ length: columns }, () => 1);
  const out: Place[] = [];
  const put = (i: number, column: number) => {
    out[i] = { column, row: next[column - 1] };
    next[column - 1] += items[i].span;
  };
  items.forEach((it, i) => byHand(it) && put(i, it.column!));
  items.forEach((it, i) => byHand(it) || put(i, next.indexOf(Math.min(...next)) + 1));
  return out;
}

/**
 * Where in a column a card goes when its top edge is `top` rows down: past every card whose
 * middle is above that. `spans` are the other cards in the column, as if it were not there,
 * so the answer does not depend on where it is now and it never swaps back and forth.
 */
export function dropIndex(spans: readonly number[], top: number): number {
  let from = 0;
  for (let i = 0; i < spans.length; i++) {
    if (top < from + spans[i] / 2) return i;
    from += spans[i];
  }
  return spans.length;
}
