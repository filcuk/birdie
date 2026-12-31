<script lang="ts">
  // The mixes, as cassettes in one row: the built-in modes, the user's saved mixes, Custom
  // when there is an unsaved mix to show or bring back, and Blank for a new, empty mix. On a
  // touch screen the row scrolls sideways and fades out where there is more. With a mouse it
  // is a shelf (shelf.ts): whole cassettes face out, and the spine of the next one stands
  // at an end where there are more.
  // The reels of the chosen one turn with the playhead. Pressing it again turns it over
  // (CassetteBack): a built-in mode to read its back, an own mix also to name it, describe
  // it, export or delete it.
  import NotebookText from '@lucide/svelte/icons/notebook-text';
  import Pencil from '@lucide/svelte/icons/pencil';
  import CassetteBack from './CassetteBack.svelte';
  import { onMount, tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { mixCategories, modeGroups } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { STILL, windReels } from './reels';
  import { positions, reveal, shelf, type Room, type Shelf } from './shelf';

  let chips: HTMLDivElement;
  let band: HTMLDivElement;
  /** The nearest cassette out of view on either side, shown by its spine. */
  type Spine = { name: string; own: boolean } | null;
  let more: { left: Spine; right: Spine } = $state({ left: null, right: null });
  /** Kept clear beside the chosen one, so it is not under the fade or a spine. */
  const CLEAR = 52;
  /** How far a press on a spine moves the row, at most. */
  const STEP = 3;
  /** A spine's width, in rem (see `.spine`). */
  const SPINE = 1.2;

  /** With a mouse: the cassettes stand on a shelf. */
  let onShelf = $state(false);
  /** The first cassette face out on the shelf, how far they are moved and where the right spine stands. */
  let first = 0;
  let place: { shift: number; right: number; width: number } | null = $state(null);

  const cassettes = () => [...chips.querySelectorAll<HTMLElement>(':scope > button')];
  const spineOf = (b: Element | undefined): Spine =>
    b ? { name: b.querySelector('.label')?.textContent ?? '', own: !!b.querySelector('.own') } : null;

  function room(): Room {
    const list = cassettes();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return {
      total: list.length,
      width: band.getBoundingClientRect().width,
      cassette: list[0]?.getBoundingClientRect().width ?? 0,
      spine: SPINE * rem,
      gap: parseFloat(getComputedStyle(chips).columnGap) || 0,
    };
  }

  function arrange(s: Shelf, r = room()) {
    const list = cassettes();
    first = s.first;
    const p = positions(r, s);
    place = { ...p, width: Math.max(0, p.right - r.gap) };
    const left = s.left ? spineOf(list[s.first - 1]) : null;
    const right = s.right ? spineOf(list[s.first + s.count]) : null;
    if (JSON.stringify({ left, right }) !== JSON.stringify(more)) more = { left, right };
  }

  function measure() {
    if (onShelf) {
      arrange(shelf(room(), first));
      return;
    }
    const { scrollLeft, clientWidth, scrollWidth } = chips;
    const fade = parseFloat(getComputedStyle(chips).getPropertyValue('--fade')) * 16 || 56;
    let left: Spine = null;
    let right: Spine = null;
    for (const b of chips.querySelectorAll<HTMLElement>(':scope > button')) {
      const x = b.offsetLeft - chips.offsetLeft - scrollLeft;
      // Out of view: most of it is beyond the fade.
      const middle = x + b.offsetWidth / 2;
      if (scrollLeft > 4 && middle < fade / 2) left = spineOf(b);
      if (!right && scrollLeft + clientWidth < scrollWidth - 4 && middle > clientWidth - fade / 2) right = spineOf(b);
    }
    if (JSON.stringify({ left, right }) !== JSON.stringify(more)) more = { left, right };
  }

  /**
   * Turns the spine over, like taking the cassette out to look at it, while the shelf moves on
   * by up to three cassettes; then the spine of the next one comes round.
   */
  async function flip(e: MouseEvent & { currentTarget: HTMLElement }, direction: 1 | -1) {
    const spine = e.currentTarget;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const turn = (deg: number) => `perspective(12rem) rotateY(${deg}deg)`;
    if (!still) {
      await spine.animate([{ transform: turn(0) }, { transform: turn(direction * 90) }], { duration: 140, easing: 'ease-in' })
        .finished;
    }
    arrange(shelf(room(), first + direction * STEP));
    if (!still && spine.isConnected) {
      spine.animate([{ transform: turn(-direction * 90) }, { transform: turn(0) }], { duration: 220, easing: 'ease-out' });
    }
  }

  /** A cassette reached with the keyboard comes face out. */
  function onfocusin(e: FocusEvent) {
    if (!onShelf) return;
    const i = cassettes().indexOf(e.target as HTMLElement);
    if (i >= 0) arrange(reveal(room(), first, i));
  }

  onMount(() => {
    const mouse = matchMedia('(hover: hover) and (pointer: fine)');
    const follow = () => {
      onShelf = mouse.matches;
      if (!onShelf) place = null;
      tick().then(measure);
    };
    follow();
    mouse.addEventListener('change', follow);
    // Sideways scrolling (or Shift and the wheel) moves the shelf a cassette at a time.
    let swept = 0;
    const onwheel = (e: WheelEvent) => {
      if (!onShelf) return;
      const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!by) return;
      e.preventDefault();
      swept += by;
      if (Math.abs(swept) < 40) return;
      arrange(shelf(room(), first + Math.sign(swept)));
      swept = 0;
    };
    chips.addEventListener('wheel', onwheel, { passive: false });
    const observer = new ResizeObserver(measure);
    observer.observe(band);
    // The reels follow the playhead, also while it is dragged. Written straight to the
    // cassette, as it changes every frame.
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const at = () => player.scrubbing ?? player.engine.now();
    let reels = STILL;
    let head = at();
    let last = performance.now();
    let frame = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const now = at();
      const next = windReels(reels, now - head, Math.max(0, t - last) / 1000);
      head = now;
      last = t;
      if (next.angle !== reels.angle && !still.matches) {
        chips.querySelector<HTMLElement>('.active')?.style.setProperty('--turn', `${next.angle.toFixed(1)}deg`);
      }
      reels = next;
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      mouse.removeEventListener('change', follow);
      chips.removeEventListener('wheel', onwheel);
    };
  });

  const blank = $derived(player.isBlank);
  /** An unsaved mix with something in it is selected. */
  const custom = $derived(player.isCustom && !blank);

  const modeShares = new Map(MODES.map((m) => [m.id, mixCategories(modeGroups(m))]));

  /** Whether the chosen cassette is turned over. */
  let turned = $state(false);
  /** Writing on the back of an unsaved mix saves it, which must not turn it back. */
  let naming = false;

  // Choosing another mix turns the cassette back.
  $effect(() => {
    void player.mode;
    void player.savedId;
    if (naming) naming = false;
    else turned = false;
  });

  // Keeps the selected chip in view, without scrolling the page.
  $effect(() => {
    void player.mode;
    void player.savedId;
    void blank;
    void custom;
    void player.savedMixes;
    void player.custom;
    tick().then(() => {
      if (!chips) return;
      measure();
      const chip = chips?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!chip) return;
      if (onShelf) {
        arrange(reveal(room(), first, cassettes().indexOf(chip)));
        return;
      }
      const left = chip.offsetLeft - chips.offsetLeft;
      if (left - CLEAR < chips.scrollLeft) chips.scrollLeft = left - CLEAR;
      else if (left + chip.offsetWidth + CLEAR > chips.scrollLeft + chips.clientWidth)
        chips.scrollLeft = left + chip.offsetWidth - chips.clientWidth + CLEAR;
    });
  });

</script>

<section class="modes" aria-label="Mix">
  <div class={['band', { shelf: onShelf }]} bind:this={band} style:--right={place && `${place.right}px`}>
    <div
      class={['chips', { left: !!more.left, right: !!more.right }]}
      onscroll={measure}
      {onfocusin}
      role="radiogroup"
      aria-label="Mix"
      bind:this={chips}
      style:--shift={place && `${place.shift}px`}
      style:width={place && `${place.width}px`}
    >
      {#each MODES as m (m.id)}
        <button
          role="radio"
          aria-checked={player.mode === m.id}
          class={{ active: player.mode === m.id }}
          title={player.mode === m.id ? 'Read the back' : m.name}
          onclick={() => (player.mode === m.id ? (turned = true) : player.applyMode(m.id))}
        >
          {@render face(m.name, modeShares.get(m.id) ?? [], player.mode === m.id ? 'read the back' : undefined)}
        </button>
      {/each}
      {#each player.savedMixes as m (m.id)}
        {const selected = $derived(player.savedId === m.id)}
        <button
          role="radio"
          aria-checked={selected}
          class={{ active: selected }}
          title={selected ? `Turn “${m.name}” over to name or describe it` : m.name}
          onclick={() => (selected ? (turned = true) : player.applySaved(m.id))}
        >
          {@render face(m.name, mixCategories(selected ? player.groups : m.groups), selected ? 'edit' : undefined, true)}
        </button>
      {/each}
      {#if custom || player.custom}
        <button
          role="radio"
          aria-checked={custom}
          class={{ active: custom }}
          title={custom ? 'Turn it over to name and keep it' : undefined}
          onclick={() => (custom ? (turned = true) : player.restoreCustom())}
        >
          {@render face('Custom', mixCategories(custom ? player.groups : (player.custom?.groups ?? [])), custom ? 'name it' : undefined, true)}
        </button>
      {/if}
      <button
        role="radio"
        aria-checked={blank}
        class={['new', { active: blank }]}
        title="Start a blank mix"
        onclick={() => player.newMix()}
      >
        {@render face('Blank', [], undefined, true)}
      </button>
    </div>
    <!-- For the mouse only: fingers swipe, and the keyboard reaches every cassette itself. -->
    <div class="arrows" aria-hidden="true">
      {#if more.left}{@render spine(more.left, -1)}{/if}
      {#if more.right}{@render spine(more.right, 1)}{/if}
    </div>
  </div>
</section>

<CassetteBack bind:open={turned} onnamed={() => (naming = true)} />

<!-- The next cassette out of view, seen from its side: a narrow shell with its name along a strip of label. -->
{#snippet spine(next: NonNullable<Spine>, direction: 1 | -1)}
  <button class={['spine', { last: direction === 1 }]} tabindex={-1} title="More mixes" onclick={(e) => flip(e, direction)}>
    <span class={['strip', { own: next.own }]}>{next.name}</span>
  </button>
{/snippet}

<!-- A cassette from the front: a paper label with the name, the window with its two reels, and
     along the label's foot what the mix is made of, like the language bar of a code repository:
     a segment per category, as wide as its share. Only the name is read out. `action` is what
     pressing the chosen one does. -->
{#snippet face(name: string, shares: { category: string; share: number }[], action?: string, own = false)}
  <span class={['paper', { own }]}>
    <span class="title">
      <span class="label">{name}</span>
      {#if action}<span class="visually-hidden">, {action}</span>{/if}
    </span>
    <span class="window" aria-hidden="true"><span class="reel"></span><span class="reel"></span></span>
    <span class="shares" aria-hidden="true">
      {#each shares as { category, share } (category)}
        <span style:flex-grow={share} style:background="var(--cat-{category})"></span>
      {/each}
    </span>
  </span>
  <span class="foot" aria-hidden="true"></span>
  {#if action}
    <span class="mark" aria-hidden="true">{#if action === 'read the back'}<NotebookText />{:else}<Pencil />{/if}</span>
  {/if}
{/snippet}

<style>
  .modes {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }
  /* One row; the rest scrolls sideways, edge to edge on a phone. */
  .band {
    position: relative;
    min-width: 0;
  }
  .band {
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --paper: #fffdf5;
  }
  .chips {
    display: flex;
    gap: 0.4rem;
    margin: 0 -1rem;
    padding: 1px 1rem 5px;
    overflow-x: auto;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    /* Fades out on a side where there is more. */
    --fade: 3.5rem;
    mask-image: linear-gradient(to right, transparent, #000 var(--from, 0px) calc(100% - var(--to, 0px)), transparent);
  }
  .chips.left {
    --from: var(--fade);
  }
  .chips.right {
    --to: var(--fade);
  }
  .arrows {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .arrows {
      display: contents;
    }
  }
  /* As tall as the cassettes, with their shell. */
  .spine {
    position: absolute;
    top: 1px;
    left: -0.4rem;
    box-sizing: border-box;
    display: flex;
    width: 1.2rem;
    height: 4.6rem;
    padding: 0.35rem 0.2rem;
    border: 1px solid var(--edge);
    border-radius: 3px;
    background-color: var(--surface-3);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.2);
  }
  .spine.last {
    right: -0.4rem;
    left: auto;
  }
  /* With a mouse: a shelf, whole cassettes between the spines, moved along instead of scrolled. */
  .shelf .chips {
    margin: 0;
    padding: 1px 0 5px;
    /* Cut off exactly at the ends, but not the shadows below. */
    overflow-x: clip;
    overflow-y: visible;
    mask-image: none;
  }
  .shelf .chips > button {
    translate: var(--shift, 0px) 0;
    transition: translate 0.3s ease;
  }
  .shelf .spine {
    left: 0;
  }
  .shelf .spine.last {
    left: var(--right);
    right: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    .shelf .chips > button {
      transition: none;
    }
  }
  .strip {
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border-radius: 1px;
    background: var(--paper);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12);
    color: var(--text-primary);
    writing-mode: vertical-rl;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-size: 0.6rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  .strip.own {
    font-family: var(--font-hand);
    font-weight: 400;
    letter-spacing: 0;
    text-transform: none;
  }
  @media (prefers-color-scheme: dark) {
    .band {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.12;
      --paper: #45423c;
    }
  }
  /* The cassette's shell, all of one size, with the edge and shadow of the keys (LampKey). */
  .chips button {
    flex: none;
    /* Keeps the hidden text for screen readers inside the row, or it widens the page. */
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 7.9rem;
    height: 4.6rem;
    padding: 5px 6px 0;
    border: 1px solid var(--edge);
    border-radius: 0.4rem;
    background-color: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
    line-height: 1.4;
    white-space: nowrap;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  .paper {
    flex: 1;
    align-self: stretch;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    border-radius: 3px;
    overflow: hidden;
    background: var(--paper);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12);
  }
  .title {
    flex: 1;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    width: 100%;
    padding: 0 0.2rem;
  }
  /* Printed on a bought tape. */
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-weight: 600;
    font-size: 0.8rem;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  /* One's own: a blank label with a strip of sticker slapped across it, written on by hand. */
  .own {
    background: color-mix(in srgb, var(--paper) 45%, var(--surface-3));
  }
  .own .title {
    padding: 0 0.15rem;
  }
  .own .label {
    flex: 0 1 auto;
    padding: 0 0.25rem;
    border-radius: 1px;
    background: var(--paper);
    box-shadow: 0 1px 1.5px rgb(0 0 0 / 0.25);
    font-family: var(--font-hand);
    font-weight: 400;
    font-size: 0.75rem;
    line-height: 1.5;
    letter-spacing: -0.01em;
    text-transform: none;
    rotate: -2deg;
  }
  /* What pressing the chosen one does, on the shell beside the foot. */
  .mark {
    position: absolute;
    right: 3px;
    bottom: 2px;
    display: grid;
    color: var(--on-accent);
  }
  .mark :global(.lucide-icon) {
    width: 0.85rem;
    height: 0.85rem;
  }
  .window {
    flex: none;
    display: flex;
    justify-content: space-between;
    width: 2.9rem;
    margin-bottom: 0.3rem;
    padding: 2px 3px;
    border-radius: 0.5rem;
    background: #34302c;
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.6);
  }
  /* A hub with six teeth. */
  .reel {
    rotate: var(--turn, 0deg);
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 50%;
    background:
      radial-gradient(circle, #34302c 0 28%, transparent 32%),
      repeating-conic-gradient(#34302c 0 18deg, #e9e6dd 18deg 60deg);
    box-shadow: 0 0 0 1px #e9e6dd;
  }
  .shares {
    flex: none;
    align-self: stretch;
    display: flex;
    gap: 1px;
    height: 6px;
  }
  .shares span {
    flex-basis: 0;
    min-width: 3px;
  }
  /* The thicker part where the tape comes out. */
  .foot {
    flex: none;
    width: 68%;
    height: 0.6rem;
    margin-top: 5px;
    clip-path: polygon(6% 0, 94% 0, 100% 100%, 0 100%);
    background: linear-gradient(rgb(0 0 0 / 0.2) 1px, rgb(0 0 0 / 0.1) 1px);
  }
  /* The one in the player: its shell in the accent colour, its reels turning with the playhead (set in the script). */
  .chips button.active {
    --edge: color-mix(in srgb, var(--accent), #000 30%);
    --top: 0.25;
    background-color: var(--accent);
    --shade: #000;
  }
  /* A blank cassette: nothing on its label yet. */
  .new:not(.active) .paper {
    background: color-mix(in srgb, var(--paper) 45%, var(--surface-3));
  }
  .chips .new.active {
    cursor: default;
    --state: 0%;
  }
</style>
