<script lang="ts">
  // Patch cables over the cards: one from each Follow module to the sound it follows in
  // another card, sagging like a real cable. It glows as the followed sound swells,
  // and is a faint dashed line while Follow is off. Drawn above the cards, but never
  // in the way of a press.
  import { tick } from 'svelte';
  import { GROUPS_BY_ID, VOICES_BY_ID } from '../data/catalogue';
  import { follows, groupLeaders } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { displayLevel, NEW_SWING, swingStep } from './visualiser';

  /** The list of cards the cables run across. */
  const { list }: { list: HTMLElement | undefined } = $props();

  interface Wire {
    id: string;
    key: string;
    on: boolean;
    colour: string;
    d: string;
    from: { x: number; y: number };
    to: { x: number; y: number };
  }

  let svg: SVGSVGElement | undefined = $state();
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
    if (!list || !svg) return;
    let cancelled = false;
    tick().then(() => {
      if (cancelled || !list || !svg) return;
      const box = svg.getBoundingClientRect();
      const centre = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
      };
      wires = current.flatMap((link) => {
        const from = centre(list.querySelector(`[data-follow="${link.group}"] .dot`));
        const to = centre(list.querySelector(`[data-key="${CSS.escape(link.key)}"] .dot`));
        if (!from || !to) return [];
        // An S between the two jacks, leaving and arriving upright, hanging a little lower
        // the further it reaches, like a short patch cable.
        const sag = 10 + Math.hypot(to.x - from.x, to.y - from.y) * 0.06;
        const mid = (from.y + to.y) / 2 + sag;
        const d = `M${from.x},${from.y} C${from.x},${mid} ${to.x},${mid} ${to.x},${to.y}`;
        return [{ id: link.id, key: link.key, on: link.on, colour: link.colour, d, from, to }];
      });
    });
    return () => {
      cancelled = true;
    };
  });

  // Brightness follows each leader, written straight to the cables: they change every frame.
  $effect(() => {
    const live = wires.filter((w) => w.on);
    if (!svg || !live.length || player.status !== 'playing' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      svg?.querySelectorAll<SVGGElement>('g.wire').forEach((g) => g.style.removeProperty('--activity'));
      return;
    }
    const swings = new Map(live.map((w) => [w.id, NEW_SWING]));
    const groups = new Map(live.map((w) => [w.id, svg!.querySelector<SVGGElement>(`g.wire[data-id="${CSS.escape(w.id)}"]`)]));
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
        groups.get(w.id)?.style.setProperty('--activity', activity.toFixed(2));
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<li class="wires" aria-hidden="true">
  <svg bind:this={svg}>
    {#each wires as w (w.id)}
      <g class={['wire', { on: w.on }]} data-id={w.id} style:--wire={w.colour}>
        <path class="glow" d={w.d} />
        <path class="core" d={w.d} />
        <circle class="jack" cx={w.from.x} cy={w.from.y} r="5" />
        <circle class="jack" cx={w.to.x} cy={w.to.y} r="5" />
      </g>
    {/each}
  </svg>
</li>

<style>
  .wires {
    position: absolute;
    inset: 0;
    z-index: 1;
    list-style: none;
    pointer-events: none;
  }
  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  path,
  .jack {
    fill: none;
    stroke: var(--wire);
    stroke-linecap: round;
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
  .glow,
  .jack {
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
  .on .jack {
    stroke-width: 1.5;
    opacity: 0.6;
  }
</style>
