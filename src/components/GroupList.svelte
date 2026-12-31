<script lang="ts">
  // The groups in the mix, below a bar to add them, show or hide the follow cables, sort and manage them. "Manage" swaps each card for a tile of the same size
  // and place with only its name, a grip and an eject key, so the layout does not
  // jump. A tile can be dropped anywhere in any column, and the cards then stay in the columns
  // they were left in; Sort puts them back in even ones.
  import ArrowDownWideNarrow from '@lucide/svelte/icons/arrow-down-wide-narrow';
  import Cable from '@lucide/svelte/icons/cable';
  import Check from '@lucide/svelte/icons/check';
  import Eject from '@lucide/svelte/icons/eject';
  import LayoutGrid from '@lucide/svelte/icons/layout-grid';
  import Plus from '@lucide/svelte/icons/plus';
  import { tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { CATEGORIES, GROUPS_BY_ID } from '../data/catalogue';
  import { groupLeaders, type GroupState } from '../state/mix';
  import { player } from '../state/player.svelte';
  import GroupCard, { rowSpan, UNIT } from './GroupCard.svelte';
  import { columnsFor, dropIndex, placeCards, type Place } from './columns';
  import FollowWires from './FollowWires.svelte';
  import LampKey from './LampKey.svelte';

  /** Opens the list of sounds to add. */
  const { onadd }: { onadd: () => void } = $props();

  /** Narrowest a card column gets, and the gap between columns, in rem (as in the CSS). */
  const COLUMN_REM = 19.5;
  const GAP_REM = 0.5;

  /** Distance from the page's top or bottom edge where dragging scrolls the page, and pixels per frame. */
  const EDGE = 110;
  const SCROLL_SPEED = 7;

  interface Drag {
    id: string;
    pointer: number;
    /** Group IDs down each column while dragging; saved when the tile is let go. */
    cols: string[][];
    /** The same when it was picked up, to tell whether anything moved. */
    before: string;
    clientX: number;
    clientY: number;
    /** Pointer, in list coordinates. */
    x: number;
    y: number;
    /** Where in the tile it was picked up. */
    grabX: number;
    grabY: number;
    /** Where the tile sits in the layout now, without the drag offset. */
    baseX: number;
    baseY: number;
  }

  let managing = $state(false);
  let drag: Drag | null = $state(null);
  let list: HTMLUListElement | undefined = $state();
  /** Card heights, kept from the cards so the tiles match them. */
  const heights: Record<string, number> = $state({});
  const tiles: Record<string, HTMLElement> = {};

  const canManage = $derived(player.groups.length > 0);
  const canDrag = $derived(player.groups.length > 1);
  /** Whether any card follows a sound in another, so there is a cable to show. */
  const hasWires = $derived(player.groups.some((g) => groupLeaders(player.groups, g).length > 0));
  /** Removing the last group leaves Manage. */
  $effect(() => {
    if (!canManage) managing = false;
  });
  const shown = $derived.by((): GroupState[] => {
    if (!drag) return player.groups;
    const byId = new Map(player.groups.map((g) => [g.id, g]));
    return drag.cols.flat().map((id) => byId.get(id)!).filter(Boolean);
  });
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  /**
   * Columns the list has room for, from its width: cards at least COLUMN_REM wide, GAP_REM apart.
   * Not read from the grid's tracks, as cards placed in a column the grid no longer has keep
   * it alive as an implicit track, so the count would never go down.
   */
  let columns = $state(1);
  $effect(() => {
    const el = list;
    if (!el) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      columns = columnsFor(el.clientWidth, COLUMN_REM * rem, GAP_REM * rem);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  });
  const spanOf = (id: string) => rowSpan(heights[id] ?? 0);
  const places = $derived.by(() => {
    const at = new Map(drag?.cols.flatMap((ids, c) => ids.map((id) => [id, c + 1] as const)));
    const out = placeCards(
      shown.map((g) => ({
        span: spanOf(g.id),
        category: GROUPS_BY_ID.get(g.group)?.category ?? '',
        column: at.get(g.id) ?? g.column,
        columns: drag ? columns : g.columns,
      })),
      columns,
    );
    return new Map(shown.map((g, i) => [g.id, out[i]]));
  });
  /** Group IDs down each column, as they are now. */
  function currentColumns(): string[][] {
    const cols: string[][] = Array.from({ length: columns }, () => []);
    for (const g of shown) cols[places.get(g.id)!.column - 1].push(g.id);
    for (const ids of cols) ids.sort((a, b) => places.get(a)!.row - places.get(b)!.row);
    return cols;
  }
  /** The columns with a tile moved to column `to` (from 0), its top edge `top` rows down. */
  function moved(cols: string[][], id: string, to: number, top: number): string[][] {
    const out = cols.map((ids) => ids.filter((x) => x !== id));
    out[to].splice(dropIndex(out[to].map(spanOf), top), 0, id);
    return out;
  }
  const area = (place: Place | undefined, id: string) =>
    place ? `${place.row} / span ${spanOf(id)}` : `span ${spanOf(id)}`;

  /** Its category, unless the group is named the same; as on the card. */
  const categoryOf = (group: GroupState) => {
    const catalogue = GROUPS_BY_ID.get(group.group);
    const name = CATEGORIES.find((c) => c.id === catalogue?.category)?.name;
    return name === catalogue?.name ? undefined : name;
  };
  const labelOf = (group: GroupState) => player.labels.get(group.id) ?? group.group;

  function start(e: PointerEvent & { currentTarget: HTMLElement }, id: string) {
    // A finger must use the grip, so the rest of the tile still scrolls the page.
    const onHandle = (e.target as Element).closest('.grip');
    if ((e.target as Element).closest('button')) return;
    if (drag || !canDrag || !list || e.button !== 0 || (e.pointerType !== 'mouse' && !onHandle)) return;
    const tile = e.currentTarget;
    tile.setPointerCapture(e.pointerId);
    const r = list.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const cols = currentColumns();
    drag = {
      id,
      pointer: e.pointerId,
      cols,
      before: JSON.stringify(cols),
      clientX: e.clientX,
      clientY: e.clientY,
      x,
      y,
      grabX: x - tile.offsetLeft,
      grabY: y - tile.offsetTop,
      baseX: tile.offsetLeft,
      baseY: tile.offsetTop,
    };
    requestAnimationFrame(autoScroll);
  }

  async function update() {
    if (!drag || !list) return;
    const r = list.getBoundingClientRect();
    drag.x = drag.clientX - r.left;
    drag.y = drag.clientY - r.top;
    const d = drag;
    const tile = tiles[d.id];
    if (!tile) return;
    // The column its middle is over, and in it wherever its top edge has got to.
    const middle = d.x - d.grabX + tile.offsetWidth / 2;
    const to = Math.min(columns - 1, Math.max(0, Math.floor((middle / list.clientWidth) * columns)));
    // The window may have been made narrower or wider meanwhile.
    const now = d.cols.length === columns ? d.cols : currentColumns();
    const cols = moved(now, d.id, to, (d.y - d.grabY) / UNIT);
    if (JSON.stringify(cols) === JSON.stringify(d.cols)) return;
    d.cols = cols;
    await tick();
    if (drag === d) {
      d.baseX = tile.offsetLeft;
      d.baseY = tile.offsetTop;
    }
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== drag?.pointer) return;
    // Let go where the browser did not say so, outside the window for example.
    if (!e.buttons) return end(e, true);
    drag.clientX = e.clientX;
    drag.clientY = e.clientY;
    update();
  }

  function end(e: PointerEvent, keep: boolean) {
    if (e.pointerId !== drag?.pointer) return;
    const { cols, before } = drag;
    const after = JSON.stringify(cols);
    drag = null;
    if (keep && after !== before) player.arrange(JSON.parse(after));
  }

  function autoScroll() {
    if (!drag) return;
    // The page scrolls in its own element, above the playback panel (App).
    const page = list?.closest('.page');
    const box = page?.getBoundingClientRect();
    const direction = !box ? 0 : drag.clientY < box.top + EDGE ? -1 : drag.clientY > box.bottom - EDGE ? 1 : 0;
    if (direction) {
      page?.scrollBy(0, direction * SCROLL_SPEED);
      update();
    }
    requestAnimationFrame(autoScroll);
  }

  /** Up and down within a column, left and right to the next one at the same height; with one column all four move along it. */
  async function key(e: KeyboardEvent, id: string) {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (drag || !step) return;
    e.preventDefault();
    let cols = currentColumns();
    const column = cols.findIndex((ids) => ids.includes(id));
    if (columns > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (!cols[column + step]) return;
      cols = moved(cols, id, column + step, places.get(id)!.row - 1);
    } else {
      const ids = cols[column];
      const i = ids.indexOf(id);
      if (!ids[i + step]) return;
      [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    }
    player.arrange(cols);
    await tick();
    tiles[id]?.querySelector<HTMLElement>('.grip')?.focus();
  }
  /** Where a tile is, for screen readers. */
  function whereabouts(id: string): string {
    const cols = currentColumns();
    const column = cols.findIndex((ids) => ids.includes(id));
    const place = `${cols[column].indexOf(id) + 1} of ${cols[column].length}`;
    return columns > 1 ? `${place} in column ${column + 1} of ${columns}` : place;
  }
</script>

<!-- Not on the tile: it moves in the document as it changes place, which ends its pointer capture. -->
<svelte:window onpointermove={move} onpointerup={(e) => end(e, true)} onpointercancel={(e) => end(e, false)} />

<div class="bar">
  {#if managing && canManage}
    {const hint = $derived(canDrag ? 'Drag the cards to where you want them, or eject one to remove it.' : 'Eject the card to remove it.')}
    <span class="hint" title={hint}>{hint}</span>
  {:else}
    <LampKey small label onclick={onadd}><Plus />Add a sound</LampKey>
    <LampKey
      small
      label
      light={hasWires && player.showWires ? 'var(--accent-light)' : undefined}
      aria-pressed={player.showWires}
      aria-label="Wires"
      title={hasWires ? (player.showWires ? 'Hide the cables between the cards' : 'Show the cables between the cards') : 'No card follows a sound in another, so there are no cables'}
      disabled={!hasWires}
      onclick={() => player.toggleWires()}
    >
      <Cable /><span class="text">Wires</span>
    </LampKey>
    {#if canDrag}
      <LampKey
        small
        label
        title="Put the cards in the order of the Add a sound list, in even columns"
        aria-label="Sort"
        disabled={player.isSorted}
        onclick={() => player.sort()}
      >
        <ArrowDownWideNarrow /><span class="text">Sort</span>
      </LampKey>
    {/if}
  {/if}
  {#if canManage}
    <LampKey
      small
      label
      light={managing ? 'var(--accent-light)' : undefined}
      aria-pressed={managing}
      aria-label={managing ? 'Done' : 'Manage'}
      title={managing ? 'Done' : 'Remove cards or change their order'}
      onclick={() => (managing = !managing)}
    >
      {#if managing}<Check />{:else}<LayoutGrid />{/if}<span class="text">{managing ? 'Done' : 'Manage'}</span>
    </LampKey>
  {/if}
</div>

{#if managing && canManage}
  <ul class={['groups', 'cards', { dragging: drag }]} style:--columns={columns} bind:this={list}>
    {#if drag}
      <!-- The free place the tile would drop into. -->
      <li class="bay" aria-hidden="true" style:grid-column={places.get(drag.id)?.column} style:grid-row={area(places.get(drag.id), drag.id)}></li>
    {/if}
    {#each shown as group (group.id)}
      <li
        class={['tile', { held: drag?.id === group.id, fixed: !canDrag, active: player.isGroupActive(group.id) }]}
        style:--cat="var(--cat-{GROUPS_BY_ID.get(group.group)?.category})"
        style:height={heights[group.id] ? `${heights[group.id]}px` : null}
        style:grid-column={places.get(group.id)?.column}
        style:grid-row={area(places.get(group.id), group.id)}
        style:transform={drag?.id === group.id ? `translate(${drag.x - drag.grabX - drag.baseX}px, ${drag.y - drag.grabY - drag.baseY}px)` : null}
        bind:this={tiles[group.id]}
        animate:flip={{ duration: drag?.id === group.id || reduceMotion.matches ? 0 : 150 }}
        onpointerdown={(e) => start(e, group.id)}
      >
        <span class="swatch" aria-hidden="true"></span>
        <span class="names" title={labelOf(group)}>
          {#if categoryOf(group)}<span class="category">{categoryOf(group)}</span>{/if}
          <span class="name">{labelOf(group)}</span>
        </span>
        {#if canDrag}
          <!-- For a finger and the arrow keys; a mouse can drag the tile anywhere. -->
          <span
            class="grip"
            role="button"
            tabindex="0"
            aria-label="Move {labelOf(group)}, {whereabouts(group.id)}. Use the arrow keys."
            onkeydown={(e) => key(e, group.id)}
          ></span>
        {/if}
        <span class="eject">
          <LampKey small light="var(--critical)" title="Remove" aria-label="Remove {labelOf(group)}" onclick={() => player.remove(group.id)}><Eject /></LampKey>
        </span>
      </li>
    {/each}
  </ul>
{:else}
  <ul class="groups cards" style:--columns={columns} bind:this={list}>
    {#each player.groups as group (group.id)}
      <GroupCard {group} column={places.get(group.id)?.column} row={area(places.get(group.id), group.id)} bind:height={heights[group.id]} />
    {/each}
    {#if player.showWires}<FollowWires {list} />{/if}
  </ul>
{/if}

<style>
  /* A size container, so its buttons can drop their words when it is narrow. */
  .bar {
    container-type: inline-size;
    display: flex;
    align-items: center;
    /* Lets the hint clip rather than widen the page. */
    min-width: 0;
    gap: 0.5rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  .bar .hint {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .bar > :global(button) {
    flex: none;
  }
  /* Add a sound on the left, the rest on the right. */
  .bar > :global(button:first-child) {
    margin-right: auto;
  }
  /* Too narrow for the words: Wires, Sort and Manage keep their icons (and their names for screen readers). */
  @container (width < 27rem) {
    .text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  .groups {
    list-style: none;
    display: grid;
    margin: 0;
    padding: 0;
    /* Tiles are placed against it while dragging. */
    position: relative;
  }
  /* As many columns as fit (--columns, worked out from the width in the script). Rows are
     tiny and each card spans as many as it is tall (see GroupCard); `packColumns` puts each
     card in a column and on a row, reading down each column so neighbours in the list stay
     together. */
  .cards {
    /* Its own stacking, so the cables behind the cards (FollowWires) stay above the page. */
    isolation: isolate;
    grid-template-columns: repeat(var(--columns, 1), minmax(0, 1fr));
    grid-auto-rows: 4px;
    gap: 0 0.5rem;
  }
  /* Same box as the card it stands for (GroupCard), its lamp, name and key exactly where the
     card has its lamp, name and Mute, so nothing moves on entering Manage. */
  .tile {
    --control: 2.1rem;
    box-sizing: border-box;
    align-self: start;
    min-height: 2.6rem;
    padding: calc(0.4rem - 1px) calc(0.5rem - 1px);
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    border: 1px solid var(--edge);
    border-radius: 0.6rem;
    background: var(--surface-2);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
    display: grid;
    grid-template-columns: 0.4rem 6.25rem minmax(0, 1fr) auto;
    align-content: start;
    align-items: center;
    gap: 0.5rem;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
  }
  @media (hover: hover) {
    .tile:hover {
      border-color: var(--text-secondary);
    }
  }
  @media (pointer: fine) {
    .tile {
      --control: 1.75rem;
    }
  }
  @media (prefers-color-scheme: dark) {
    .tile {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.1;
    }
  }
  /* Let into the page like the slots on the cards (GroupCard); the gap below a card is part of its span. */
  .bay {
    margin-bottom: 8px;
    border-radius: 0.6rem;
    background: color-mix(in srgb, var(--surface-3) 45%, transparent);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / 0.12),
      inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  .tile.fixed {
    cursor: default;
  }
  .tile.held {
    z-index: 2;
    background: var(--surface-3);
    box-shadow: 0 3px 10px rgb(0 0 0 / 0.3);
    cursor: grabbing;
  }
  /* As on the card, lit while the group sounds (its --tint and --lit are declared there). */
  .swatch {
    --tint: 45%;
    --c: color-mix(in srgb, var(--cat) var(--tint), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(12% + var(--lit) * 0.7), var(--c));
    --rim: color-mix(in srgb, var(--c), #000 25%);
    height: 1.7rem;
    border-radius: 0.2rem;
    background: radial-gradient(ellipse at 45% 40%, var(--hot) 0 10%, var(--c) 55%, var(--rim) 100%);
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.2),
      0 0 0.45rem color-mix(in srgb, var(--cat) var(--lit), transparent);
    transition:
      --tint 0.25s ease-out,
      --lit 0.25s ease-out;
  }
  .active .swatch {
    --tint: 100%;
    --lit: 100%;
    transition-duration: 0.05s;
  }
  .names {
    display: grid;
    min-width: 0;
    line-height: 1.15;
  }
  .category,
  .name {
    min-width: 0;
    margin-bottom: -0.2em;
    padding-bottom: 0.2em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .category {
    font-size: 0.7rem;
    color: var(--text-secondary);
  }
  .name {
    font-size: 0.95rem;
    font-weight: 600;
  }
  /* Ridges to hold it by, where the card has its fader. */
  .grip {
    height: var(--control);
    border-radius: 0.3rem;
    background: repeating-linear-gradient(
        90deg,
        rgb(0 0 0 / calc(0.1 + var(--dark, 0) * 0.35)) 0 1px,
        rgb(255 255 255 / calc(0.9 - var(--dark, 0) * 0.78)) 1px 2px,
        transparent 2px 6px
      )
      center / calc(100% - 1rem) 50% no-repeat;
    cursor: inherit;
    /* The browser leaves touches here to us; everywhere else they scroll. */
    touch-action: none;
  }
  .grip:focus-visible {
    outline: 2px solid var(--accent);
  }
  @media (prefers-color-scheme: dark) {
    .grip {
      --dark: 1;
    }
  }
  .eject {
    grid-column: 4;
    cursor: default;
  }
  @media (prefers-reduced-motion: reduce) {
    .swatch {
      transition: none;
    }
  }
</style>
