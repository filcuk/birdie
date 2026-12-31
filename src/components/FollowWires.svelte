<script lang="ts">
  // Patch cables between the cards: one from each Follow module to the sound it follows in
  // another card, hanging in one smooth sag below the lower of the two cards (`cable` in
  // wires.ts). It is plugged in at the lower edge of each dot, so the lamps stay clear, and is in
  // front of each dot's own card until it clears its shadow, and behind the cards after that, so
  // it shows in the gaps and under them, tucked away. It glows as the followed sound swells, not
  // while it is silent, and is a faint dashed line while Follow is off. Never in the way of a press.
  import { tick } from 'svelte';
  import { GROUPS_BY_ID, VOICES_BY_ID } from '../data/catalogue';
  import { follows, groupLeaders } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { displayLevel, NEW_SWING, swingStep } from './visualiser';
  import { cable } from './wires';

  /** The list of cards the cables run across. */
  const { list }: { list: HTMLElement | undefined } = $props();

  interface Wire {
    id: string;
    key: string;
    on: boolean;
    colour: string;
    /** The two drops over the cards, and the run behind them. */
    front: string;
    back: string;
    from: { x: number; y: number };
    to: { x: number; y: number };
  }

  /** Radius of the round ends, the core's half width. */
  const CAP = 1;
  /** Radius of the glow's round ends. */
  const GLOW_CAP = 3;

  let holder: HTMLLIElement | undefined = $state();
  let wires: Wire[] = $state([]);
  /** Bumped whenever the cards may have moved or changed size. */
  let layout = $state(0);

  const links = $derived(
    player.groups.flatMap((g) =>
      groupLeaders(player.groups, g).map((l) => ({
        id: `${g.id}>${l.key}`,
        group: g.id,
        key: l.key,
        on: follows(g),
        colour: `var(--cat-${VOICES_BY_ID.get(l.voice)?.category ?? GROUPS_BY_ID.get(g.group)?.category ?? 'wind'})`,
      })),
    ),
  );

  $effect(() => {
    if (!list) return;
    const bump = () => layout++;
    const observer = new ResizeObserver(bump);
    observer.observe(list);
    for (const card of list.children) observer.observe(card);
    // Cards come and go with the groups; watch the new ones too.
    const children = new MutationObserver(() => {
      for (const card of list.children) observer.observe(card);
      bump();
    });
    children.observe(list, { childList: true });
    return () => {
      observer.disconnect();
      children.disconnect();
    };
  });

  /** Measures where each cable starts and ends, once the cards are in place. */
  $effect(() => {
    void layout;
    void player.groups;
    const current = links;
    if (!list || !holder) return;
    let cancelled = false;
    tick().then(() => {
      if (cancelled || !list || !holder) return;
      const box = holder.getBoundingClientRect();
      /** Where a cable plugs in, just under a dot so it never covers the lamp, and its card, in the layers' coordinates. */
      const jack = (el: Element | null) => {
        const card = el?.closest('.group')?.getBoundingClientRect();
        if (!el || !card) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - box.left,
          y: r.bottom + CAP - box.top,
          card: { left: card.left - box.left, top: card.top - box.top, right: card.right - box.left, bottom: card.bottom - box.top },
        };
      };
      wires = current.flatMap((link) => {
        const from = jack(list.querySelector(`[data-follow="${link.group}"] .dot`));
        const to = jack(list.querySelector(`[data-key="${CSS.escape(link.key)}"] .dot`));
        if (!from || !to) return [];
        const { front, back } = cable(from, from.card, to, to.card);
        return [{ id: link.id, key: link.key, on: link.on, colour: link.colour, front, back, from, to }];
      });
    });
    return () => {
      cancelled = true;
    };
  });

  // Brightness follows each leader, written straight to the cables: they change every frame.
  $effect(() => {
    const live = wires.filter((w) => w.on);
    if (!holder || !live.length || player.status !== 'playing' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      holder?.querySelectorAll<SVGGElement>('g.wire').forEach((g) => g.style.removeProperty('--activity'));
      return;
    }
    const swings = new Map(live.map((w) => [w.id, NEW_SWING]));
    // Both layers of each cable.
    const groups = new Map(live.map((w) => [w.id, [...holder!.querySelectorAll<SVGGElement>(`g.wire[data-id="${CSS.escape(w.id)}"]`)]]));
    let frame = 0;
    let last = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - last < 50) return;
      last = t;
      const levels = player.engine.levels();
      for (const w of live) {
        const { swing, activity } = swingStep(swings.get(w.id)!, displayLevel(levels.get(w.key) ?? 0));
        swings.set(w.id, swing);
        for (const g of groups.get(w.id) ?? []) g.style.setProperty('--activity', activity.toFixed(2));
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<!-- Two layers: behind the cards (the list stacks them, see GroupList) and in front of them. -->
<li class="wires" aria-hidden="true" bind:this={holder}>
  <svg class="back">
    {#each wires as w (w.id)}
      <g class={['wire', { on: w.on }]} data-id={w.id} style:--wire={w.colour}>
        <path class="glow" d={w.back} />
        <path class="core" d={w.back} />
      </g>
    {/each}
  </svg>
  <svg class="front">
    {#each wires as w (w.id)}
      <g class={['wire', { on: w.on }]} data-id={w.id} style:--wire={w.colour}>
        <!-- Round ends only at the dots: a cap where the layers meet would overlap and show darker. Each
             layer's opacity is on its group, so a cap and its line do not add up either. -->
        <g class="glow">
          <path d={w.front} />
          <circle class="cap" cx={w.from.x} cy={w.from.y} r={GLOW_CAP} />
          <circle class="cap" cx={w.to.x} cy={w.to.y} r={GLOW_CAP} />
        </g>
        <g class="core">
          <path d={w.front} />
          <circle class="cap" cx={w.from.x} cy={w.from.y} r={CAP} />
          <circle class="cap" cx={w.to.x} cy={w.to.y} r={CAP} />
        </g>
      </g>
    {/each}
  </svg>
</li>

<style>
  /* No z-index of its own, so each layer stacks among the cards: the back one under them
     (the cards are not positioned, so they paint over it), the front one over them but
     under a call's settings (z-index 2). */
  .wires {
    position: absolute;
    inset: 0;
    list-style: none;
    pointer-events: none;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .back {
    z-index: -1;
  }
  .front {
    z-index: 1;
  }
  path {
    fill: none;
    stroke: var(--wire);
  }
  /* Round ends, but not on the dashed line. */
  .cap {
    display: none;
    fill: var(--wire);
    stroke: none;
  }
  .on .cap {
    display: inline;
  }
  .wire {
    --activity: 0;
  }
  /* Off: a faint dashed line, just to show the two are linked. */
  .core {
    stroke-width: 1.5;
    stroke-dasharray: 3 4;
    opacity: 0.35;
  }
  .glow {
    opacity: 0;
  }
  .on .core {
    stroke-width: 2;
    stroke-dasharray: none;
    opacity: calc(0.4 + var(--activity) * 0.55);
  }
  .on .glow {
    stroke-width: 6;
    opacity: calc(var(--activity) * 0.26);
  }
</style>
