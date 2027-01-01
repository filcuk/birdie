<script lang="ts">
  // The mixes, as cassettes in one row: the built-in modes, the user's saved mixes, Custom
  // when there is an unsaved mix to show or bring back, and Blank for a new, empty mix. They
  // stand on a shelf (shelf.ts): a run of cassettes faces out and the others stand on their
  // side, spines with their names, before and after it; pressing a spine brings it face out,
  // and swiping or scrolling sideways turns them face out one after the other.
  // The reels of the chosen one turn with the playhead, and its tape runs from one to the other. Pressing it again turns it over
  // (CassetteBack): a built-in mode to read its back, an own mix also to name it, describe
  // it, export or delete it.
  import CassetteBack from './CassetteBack.svelte';
  import { onMount, tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { mixCategories, modeGroups } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { packs, REWOUND, runTape, STILL, windReels } from './reels';
  import { centreOnSpine } from './spine';
  import { facing, firstAt, offsetAt, positionAt, reach, reveal, scrollFor, shelf, step, travel, type Room, type Shelf } from './shelf';

  let chips: HTMLDivElement;
  let row: HTMLDivElement;
  let band: HTMLDivElement;
  /** Where the row scrolls: whether there is more of it out of view on either side. */
  let more = $state({ left: false, right: false });
  /** Set once the shelf is laid out, so the cassettes do not turn as the page opens. */
  let ready = $state(false);
  /** In pixels, where the row scrolls: the room it has, and that with how far it scrolls. */
  let size = $state({ room: 0, length: 0 });
  /** Where the scrolling comes to rest: with whole cassettes face out. */
  let stops: number[] = $state([]);
  /** How far to scroll to turn one cassette, as last laid out. */
  let pace = 0;
  /** A cassette's width face out, and a spine's, in rem (see `.chips button`). */
  const FRONT = 7.9;
  const SPINE = 1.2;

  /** The tape of the chosen cassette: rewound when another one is put in. */
  let tape = REWOUND;

  let view: Shelf = $state({ first: 0, count: Infinity, scroll: false });

  const cassettes = () => [...row.querySelectorAll<HTMLElement>(':scope > button')];

  function room(): Room {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return {
      total: cassettes().length,
      width: band.getBoundingClientRect().width,
      cassette: FRONT * rem,
      spine: SPINE * rem,
      gap: parseFloat(getComputedStyle(row).columnGap) || 0,
    };
  }

  function arrange(next: Shelf) {
    if (JSON.stringify(next) !== JSON.stringify(view)) view = next;
  }

  /** Whether cassette `i` stands on its side. */
  const side = (i: number) => i < view.first || i >= view.first + view.count;

  /** Pressing a spine brings it face out; pressing a cassette face out does what it does. */
  function press(i: number, act: () => void) {
    if (side(i)) bring(i);
    else act();
  }

  function insert(choose: () => void) {
    tape = REWOUND;
    choose();
  }

  /** Brings cassette `i` face out. Where the row scrolls, scrolling there turns it (`scrolled`). */
  function bring(i: number) {
    const r = room();
    const next = reveal(r, view.first, i);
    if (!next.scroll) return arrange(next);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (next.first !== firstAt(r, chips.scrollLeft)) chips.scrollTo({ left: scrollFor(r, next.first), behavior: still ? 'auto' : 'smooth' });
  }

  /** Fits the shelf to its room, the same cassettes face out. */
  function measure() {
    const r = room();
    const next = shelf(r, view.first);
    arrange(next);
    const by = next.scroll ? step(r) : 0;
    const moved = by !== pace;
    pace = by;
    size = { room: r.width, length: r.width + reach(r) };
    const count = next.scroll ? r.total - next.count + 1 : 0;
    if (moved || count !== stops.length) stops = Array.from({ length: count }, (_, n) => n * by);
    tick().then(() => {
      if (!chips) return;
      if (next.scroll && (moved || firstAt(r, chips.scrollLeft) !== next.first)) chips.scrollLeft = scrollFor(r, next.first);
      turn(r);
    });
  }

  /** The cassettes turn as the row scrolls. */
  function scrolled() {
    const r = room();
    if (view.scroll) arrange(shelf(r, firstAt(r, chips.scrollLeft)));
    turn(r);
  }

  /**
   * Turns the cassettes and moves the row to where it is scrolled. Written straight to them, as it
   * changes every frame. Where the row does not scroll they turn by themselves (`.side`).
   */
  function turn(r: Room) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = still ? firstAt(r, chips.scrollLeft) : positionAt(r, chips.scrollLeft);
    const offset = view.scroll ? offsetAt(r, at) : 0;
    row.style.transform = view.scroll ? `translateX(${-offset}px)` : '';
    cassettes().forEach((c, i) => {
      if (view.scroll) c.style.setProperty('--facing', `${facing(r, at, i)}`);
      else c.style.removeProperty('--facing');
    });
    const left = view.scroll && offset > 1;
    const right = view.scroll && offset < travel(r) - 1;
    if (left !== more.left || right !== more.right) more = { left, right };
  }

  /** A cassette reached with the keyboard comes face out. */
  function onfocusin(e: FocusEvent) {
    const target = e.target as HTMLElement;
    if (!target.matches(':focus-visible')) return;
    const i = cassettes().indexOf(target);
    if (i >= 0) bring(i);
  }

  onMount(() => {
    // Where the row does not scroll, swiping or sideways scrolling (or Shift and the wheel) moves
    // the run a cassette at a time.
    let swept = 0;
    const sweep = (by: number, step: number) => {
      swept += by;
      if (Math.abs(swept) < step) return;
      arrange(shelf(room(), view.first + Math.sign(swept)));
      swept = 0;
    };
    const onwheel = (e: WheelEvent) => {
      if (view.scroll) return;
      const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!by) return;
      e.preventDefault();
      sweep(by, 40);
    };
    chips.addEventListener('wheel', onwheel, { passive: false });
    let finger: { id: number; x: number } | null = null;
    const ondown = (e: PointerEvent) => {
      if (view.scroll || e.pointerType === 'mouse' || !e.isPrimary) return;
      finger = { id: e.pointerId, x: e.clientX };
      swept = 0;
    };
    const onmove = (e: PointerEvent) => {
      if (e.pointerId !== finger?.id) return;
      sweep(finger.x - e.clientX, 32);
      finger.x = e.clientX;
    };
    const onup = () => (finger = null);
    chips.addEventListener('pointerdown', ondown);
    // On the window: the finger may leave the row.
    window.addEventListener('pointermove', onmove);
    window.addEventListener('pointerup', onup);
    window.addEventListener('pointercancel', onup);
    measure();
    tick().then(() => requestAnimationFrame(() => (ready = true)));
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
    let chosen: HTMLElement | null = null;
    let drawn = tape;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const now = at();
      const seconds = Math.max(0, t - last) / 1000;
      const next = windReels(reels, now - head, seconds);
      tape = runTape(tape, now - head, seconds);
      head = now;
      last = t;
      const active = chips.querySelector<HTMLElement>('.active');
      if (next.angle !== reels.angle && !still.matches) active?.style.setProperty('--turn', `${next.angle.toFixed(1)}deg`);
      // By far most frames change it by less than can be seen.
      if (active !== chosen || Math.abs(tape.shown - drawn.shown) >= 2 || (tape.shown === tape.run && tape.run === 0 && drawn.shown !== 0)) {
        const { left, right } = packs(tape);
        active?.style.setProperty('--left-pack', `${left.toFixed(3)}rem`);
        active?.style.setProperty('--right-pack', `${right.toFixed(3)}rem`);
        chosen = active;
        drawn = tape;
      }
      reels = next;
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      chips.removeEventListener('wheel', onwheel);
      chips.removeEventListener('pointerdown', ondown);
      window.removeEventListener('pointermove', onmove);
      window.removeEventListener('pointerup', onup);
      window.removeEventListener('pointercancel', onup);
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
      bring(cassettes().indexOf(chip));
    });
  });

</script>

<section class="modes" aria-label="Mix">
  <div class="band" bind:this={band}>
    <div
      class={['chips', { left: more.left, right: more.right, scroll: view.scroll, ready }]}
      style:--length="{size.length}px"
      style:--room="{size.room}px"
      onscroll={scrolled}
      {onfocusin}
      role="radiogroup"
      aria-label="Mix"
      bind:this={chips}
    >
      <div class="track">
        <div class="row" bind:this={row}>
          {#each MODES as m, i (m.id)}
            {const on = $derived(player.mode === m.id)}
            <button
              role="radio"
              aria-checked={on}
              class={{ active: on, side: side(i) }}
              title={on && !side(i) ? 'Read the back' : m.name}
              onclick={() => press(i, () => (on ? (turned = true) : insert(() => player.applyMode(m.id))))}
            >
              {@render face(m.name, modeShares.get(m.id) ?? [], on ? 'read the back' : undefined, false, side(i), m.short)}
            </button>
          {/each}
          {#each player.savedMixes as m, j (m.id)}
            {const selected = $derived(player.savedId === m.id)}
            {const i = $derived(MODES.length + j)}
            <button
              role="radio"
              aria-checked={selected}
              class={{ active: selected, side: side(i) }}
              title={selected && !side(i) ? `Turn “${m.name}” over to name or describe it` : m.name}
              onclick={() => press(i, () => (selected ? (turned = true) : insert(() => player.applySaved(m.id))))}
            >
              {@render face(m.name, mixCategories(selected ? player.groups : m.groups), selected ? 'edit' : undefined, true, side(i))}
            </button>
          {/each}
          {#if custom || player.custom}
            {const i = $derived(MODES.length + player.savedMixes.length)}
            <button
              role="radio"
              aria-checked={custom}
              class={{ active: custom, side: side(i) }}
              title={custom && !side(i) ? 'Turn it over to name and keep it' : 'Custom'}
              onclick={() => press(i, () => (custom ? (turned = true) : insert(() => player.restoreCustom())))}
            >
              {@render face('Custom', mixCategories(custom ? player.groups : (player.custom?.groups ?? [])), custom ? 'name it' : undefined, true, side(i))}
            </button>
          {/if}
          {const last = $derived(MODES.length + player.savedMixes.length + (custom || player.custom ? 1 : 0))}
          <button
            role="radio"
            aria-checked={blank}
            class={['new', { active: blank, side: side(last) }]}
            title="Start a blank mix"
            onclick={() => press(last, () => insert(() => player.newMix()))}
          >
            {@render face('Blank', [], undefined, true, side(last))}
          </button>
        </div>
        {#each stops as left, n (n)}
          <span class="stop" style:left="{left}px" aria-hidden="true"></span>
        {/each}
      </div>
    </div>
  </div>
</section>

<CassetteBack bind:open={turned} onnamed={() => (naming = true)} />

<!-- A cassette from the front: a paper label with the name, the window with its two reels, and
     along the label's foot what the mix is made of, like the language bar of a code repository:
     a segment per category, as wide as its share. Only the name is read out. `action` is what
     pressing the chosen one does; `short` the name on the spine. -->
{#snippet face(name: string, shares: { category: string; share: number }[], action?: string, own = false, side = false, short = name)}
  <!-- Two sides of a box, both always there: it turns from one to the other (--facing). -->
  <span class="spine" aria-hidden="true"><span class={['strip', { own }]} {@attach centreOnSpine}><span>{short}</span></span></span>
  <span class="front">
    <span class={['paper', { own }]}>
      <span class="title">
        <span class="label">{name}</span>
        {#if action && !side}<span class="visually-hidden">, {action}</span>{/if}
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
      <!-- What pressing the chosen one again does, on a red sticker slapped on its corner. -->
      <span class="sticker" aria-hidden="true">{action === 'name it' ? 'Press to save' : 'Press to turn'}</span>
    {/if}
  </span>
{/snippet}

<style>
  .modes {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }
  .band {
    position: relative;
    min-width: 0;
  }
  .band {
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --paper: #fffdf5;
  }
  /* A shelf. The cassettes not face out stand on their side, as spines, and turn as they come
     face out or go. */
  .chips {
    padding: 1px 0 5px;
    overflow-x: auto;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    /* The cassettes change width as it scrolls; the browser must not scroll to make up for it. */
    overflow-anchor: none;
    /* Sideways swipes move the run (see the script); up and down still scrolls the page. */
    touch-action: pan-y;
  }
  .row {
    display: flex;
    gap: 0.4rem;
  }
  /* Too long for its room: it scrolls, comes to rest with whole cassettes face out, and fades out
     on a side where there is more. */
  .chips.scroll {
    scroll-snap-type: x mandatory;
    touch-action: auto;
    --fade: 1.25rem;
    mask-image: linear-gradient(to right, transparent, #000 var(--from, 0px) calc(100% - var(--to, 0px)), transparent);
  }
  /* It scrolls further than the row is long, a cassette's width for each that turns. The row
     itself stays where it is meanwhile, and the script turns the cassettes and moves it along. */
  .scroll .track {
    position: relative;
    width: var(--length);
  }
  .scroll .row {
    position: sticky;
    left: 0;
    width: var(--room);
  }
  .stop {
    position: absolute;
    top: 0;
    width: 1px;
    height: 1px;
    pointer-events: none;
    scroll-snap-align: start;
  }
  .chips.left {
    --from: var(--fade);
  }
  .chips.right {
    --to: var(--fade);
  }
  /* How far a cassette is turned: 0 on its side, 1 face out. */
  @property --facing {
    syntax: '<number>';
    inherits: true;
    initial-value: 1;
  }
  .chips button.side {
    --facing: 0;
  }
  /* The same pace at both ends, so one turning out and one turning in always take up as much room. */
  .ready .row > button {
    transition:
      --facing 0.32s ease-in-out,
      --state 0.12s ease-out;
  }
  /* Turned by the scrolling itself. */
  .ready.scroll .row > button {
    transition: --state 0.12s ease-out;
  }
  @media (prefers-reduced-motion: reduce) {
    .ready .row > button,
    .ready.scroll .row > button {
      transition: none;
    }
  }
  /* All names in one size, so the row looks even; spine.ts centres them across the strip. */
  .strip {
    flex: 1;
    align-self: stretch;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 0;
    overflow: hidden;
    border-radius: 1px;
    background: var(--paper);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12);
    color: var(--text-primary);
    writing-mode: vertical-rl;
    text-align: center;
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-size: 0.6rem;
    font-weight: 680;
    line-height: 1;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  /* Its line is wider than the strip, so that cutting off a long name leaves the tails of the letters. */
  .strip > span {
    flex: none;
    max-height: 100%;
    line-height: 2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  /* A box seen from the front, all of one size. Turning, its spine closes on the left while its
     front opens beside it, and together they are as wide as the button. */
  .chips button {
    --shell: var(--surface-3);
    --spine: 1.2rem;
    --front: 7.9rem;
    flex: none;
    /* Keeps the hidden text for screen readers inside the row, or it widens the page. */
    position: relative;
    width: calc(var(--spine) + (var(--front) - var(--spine)) * var(--facing));
    height: 4.6rem;
    padding: 0;
    border: none;
    border-radius: 0.4rem;
    background: none !important;
    color: var(--text-primary);
    font-size: 0.85rem;
    line-height: 1.4;
    white-space: nowrap;
  }
  /* The shell, with the edge and shadow of the keys (LampKey), and their film on hover (App). */
  .spine,
  .front {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    border: 1px solid var(--edge);
    border-radius: 0.4rem;
    background: linear-gradient(var(--film), var(--film)) var(--shell);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
    transform-origin: left;
  }
  /* Where the two sides meet, neither has rounded corners or an edge while it turns, or the page
     would show between them (--met: 0 at rest, 1 turning). */
  .spine {
    --away: var(--facing);
    --met: min(1, var(--facing) * 60);
    border-top-right-radius: calc(0.4rem * (1 - var(--met)));
    border-bottom-right-radius: calc(0.4rem * (1 - var(--met)));
    border-right-color: color-mix(in srgb, var(--edge) calc(100% * (1 - var(--met))), transparent);
    width: var(--spine);
    padding: 0.35rem 0.2rem;
    transform: scaleX(calc(1 - var(--facing)));
  }
  .front {
    --away: calc(1 - var(--facing));
    --met: min(1, (1 - var(--facing)) * 60);
    border-top-left-radius: calc(0.4rem * (1 - var(--met)));
    border-bottom-left-radius: calc(0.4rem * (1 - var(--met)));
    border-left-color: color-mix(in srgb, var(--edge) calc(100% * (1 - var(--met))), transparent);
    /* Overlapping a little, as the two rarely meet on a whole pixel. */
    left: max(0px, var(--spine) * (1 - var(--facing)) - 1.5px * var(--met));
    width: var(--front);
    padding: 5px 6px 0;
    transform: scaleX(var(--facing));
  }
  /* Darker the further it is turned away from the light. */
  .spine::after,
  .front::after {
    content: '';
    position: absolute;
    inset: -1px;
    border-radius: inherit;
    background: #000;
    opacity: calc(var(--away) * 0.5);
    pointer-events: none;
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
    font-weight: 680;
    font-size: 0.8rem;
    letter-spacing: 0.01em;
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
    letter-spacing: 0;
    text-transform: none;
    rotate: -2deg;
  }
  /* What pressing the chosen one again does: a red sticker slapped across its corner, over the
     stripe and the shell, clear of the name. */
  .sticker {
    position: absolute;
    right: 4px;
    bottom: 4px;
    /* Less above: the font leaves more room over its capitals than under them. */
    padding: 0.75px 4px 2.25px;
    border-radius: 2px;
    background: #d23a32;
    color: #fff;
    box-shadow: 0 1px 1.5px rgb(0 0 0 / 0.35);
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-size: 0.6rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    rotate: -8deg;
  }
  .window {
    flex: none;
    display: flex;
    justify-content: space-between;
    /* The reels a little closer than on a real one (42 of its 100 mm), which looks too wide this small. */
    width: 3.8rem;
    margin-bottom: 0.3rem;
    padding: 2px 3px;
    border-radius: 0.5rem;
    background: #34302c;
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.6);
  }
  /* The tape on the reels of the chosen one, as much of it as the window shows (see reels.ts). */
  .active .window {
    --tape: #7a5540;
    --hub: calc(3px + 0.375rem);
    background:
      radial-gradient(circle at var(--hub) 50%, var(--tape) calc(var(--left-pack, 1.5rem) - 0.5px), transparent var(--left-pack, 1.5rem)),
      radial-gradient(circle at calc(100% - var(--hub)) 50%, var(--tape) calc(var(--right-pack, 0.52rem) - 0.5px), transparent var(--right-pack, 0.52rem)),
      #34302c;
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
    --shell: var(--accent);
    --edge: color-mix(in srgb, var(--accent), #000 30%);
    --top: 0.25;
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
