<script lang="ts">
  // The groups in the mix. "Rearrange" swaps the cards for short rows that can be
  // dragged, so dragging never gets in the way of scrolling or the sliders.
  import { tick } from 'svelte';
  import { GROUPS_BY_ID } from '../data/catalogue';
  import { player } from '../state/player.svelte';
  import GroupCard from './GroupCard.svelte';

  /** Distance from the screen edge where dragging scrolls the page (clear of the pinned controls), and pixels per frame. */
  const EDGE = 110;
  const SCROLL_SPEED = 7;

  interface Drag {
    id: string;
    pointer: number;
    from: number;
    to: number;
    /** Pixels moved, including any scrolling since the start. */
    dy: number;
    startY: number;
    clientY: number;
    /** Height of a row plus the gap below it. */
    step: number;
  }

  let rearranging = $state(false);
  let drag: Drag | null = $state(null);
  let list: HTMLUListElement | undefined = $state();

  const canRearrange = $derived(player.groups.length > 1);

  function start(e: PointerEvent & { currentTarget: HTMLElement }, id: string, from: number) {
    // A finger must use the handle, so the rest of the row still scrolls the page.
    const onHandle = (e.target as Element).closest('.handle');
    if (drag || e.button !== 0 || (e.pointerType !== 'mouse' && !onHandle)) return;
    const row = e.currentTarget;
    const other = (row.nextElementSibling ?? row.previousElementSibling) as HTMLElement | null;
    if (!other) return;
    row.setPointerCapture(e.pointerId);
    drag = {
      id,
      pointer: e.pointerId,
      from,
      to: from,
      dy: 0,
      startY: e.clientY + scrollY,
      clientY: e.clientY,
      step: Math.abs(other.offsetTop - row.offsetTop),
    };
    requestAnimationFrame(autoScroll);
  }

  function update() {
    if (!drag) return;
    drag.dy = drag.clientY + scrollY - drag.startY;
    drag.to = Math.min(player.groups.length - 1, Math.max(0, drag.from + Math.round(drag.dy / drag.step)));
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== drag?.pointer) return;
    drag.clientY = e.clientY;
    update();
  }

  function end(e: PointerEvent, keep: boolean) {
    if (e.pointerId !== drag?.pointer) return;
    const { id, to } = drag;
    drag = null;
    if (keep) player.move(id, to);
  }

  function autoScroll() {
    if (!drag) return;
    const direction = drag.clientY < EDGE ? -1 : drag.clientY > innerHeight - EDGE ? 1 : 0;
    // Only towards somewhere the row can still go.
    if ((direction < 0 && drag.to > 0) || (direction > 0 && drag.to < player.groups.length - 1)) {
      scrollBy(0, direction * SCROLL_SPEED);
      update();
    }
    requestAnimationFrame(autoScroll);
  }

  /** How far a row is shifted while something is dragged past it. */
  function offset(id: string, i: number): number {
    if (!drag) return 0;
    if (id === drag.id) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.step;
    if (i < drag.from && i >= drag.to) return drag.step;
    return 0;
  }

  async function key(e: KeyboardEvent, id: string, i: number) {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
    if (drag || to < 0 || to >= player.groups.length) return;
    e.preventDefault();
    player.move(id, to);
    await tick();
    list?.querySelectorAll<HTMLElement>('.handle')[to]?.focus();
  }
</script>

{#if canRearrange}
  <div class="bar">
    {#if rearranging}<span>Drag the handles to change the order.</span>{/if}
    <button aria-pressed={rearranging} onclick={() => (rearranging = !rearranging)}>
      {rearranging ? 'Done' : 'Rearrange'}
    </button>
  </div>
{/if}

{#if rearranging && canRearrange}
  <ul class={['groups', 'rows', { dragging: drag }]} bind:this={list}>
    {#each player.groups as group, i (group.id)}
      {const label = $derived(player.labels.get(group.id) ?? group.group)}
      <li
        class={['row', { held: drag?.id === group.id }]}
        style="--cat: var(--cat-{GROUPS_BY_ID.get(group.group)?.category}); transform: translateY({offset(group.id, i)}px)"
        onpointerdown={(e) => start(e, group.id, i)}
        onpointermove={move}
        onpointerup={(e) => end(e, true)}
        onpointercancel={(e) => end(e, false)}
      >
        <span class="swatch" aria-hidden="true"></span>
        <span class="name">{label}</span>
        <button
          class="handle"
          aria-label="Move {label}, {i + 1} of {player.groups.length}. Use the up and down arrow keys."
          onkeydown={(e) => key(e, group.id, i)}
        >
          ≡
        </button>
      </li>
    {/each}
  </ul>
{:else}
  <ul class="groups cards">
    {#each player.groups as group (group.id)}
      <GroupCard {group} />
    {/each}
  </ul>
{/if}

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.75rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  .bar span {
    flex: 1;
  }
  .bar button {
    min-height: 2.25rem;
    padding: 0 0.9rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--surface-3);
    color: var(--text-primary);
  }
  .bar button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .groups {
    list-style: none;
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
  }
  /* As many columns as fit. Rows are tiny and each card spans as many as it is tall
     (see GroupCard), so a card slides up under the one above instead of lining up. */
  .cards {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 19.5rem), 1fr));
    grid-auto-rows: 4px;
    gap: 0 0.5rem;
  }
  .rows {
    max-width: 36rem;
    gap: 0.35rem;
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding-left: 0.6rem;
    border-radius: 0.6rem;
    background: var(--surface-2);
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
  }
  /* Only while dragging, so rows do not slide back when the new order lands. */
  .dragging .row:not(.held) {
    transition: transform 0.15s ease-out;
  }
  .row.held {
    z-index: 1;
    background: var(--surface-3);
    box-shadow: 0 3px 10px rgb(0 0 0 / 0.3);
    cursor: grabbing;
  }
  .swatch {
    width: 0.4rem;
    height: 1.5rem;
    border-radius: 0.2rem;
    background: var(--cat);
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
  }
  .handle {
    width: 3.5rem;
    height: 2.75rem;
    border: none;
    border-radius: 0.6rem;
    background: transparent;
    color: var(--text-secondary);
    font-size: 1.5rem;
    line-height: 1;
    cursor: inherit;
    /* The browser leaves touches here to us; everywhere else they scroll. */
    touch-action: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .dragging .row:not(.held) {
      transition: none;
    }
  }
</style>
