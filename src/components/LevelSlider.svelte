<script lang="ts">
  // Volume fader with a level meter in its track: the cap sets the volume, the lit
  // segments behind it show how loud it is now, and a line sticks at the latest peak.
  // The meter has its own fixed dB scale, the same on every fader, so they compare.
  import { onMount } from 'svelte';
  import { METER_MIN_DB, METER_ZONES, meterHeight, meterStep, SILENT_METER } from './visualiser';

  interface Props {
    value: number;
    /** What the fader is for, for screen readers. */
    label: string;
    muted?: boolean;
    /** Meter bars: 1, or 2 for left and right. */
    bars?: 1 | 2;
    /** Peaks just now (1 is full scale), one per bar. Called every animation frame. */
    read: () => readonly number[];
    /** Green, amber and red by level, peak line included, instead of the colour in `--cat`. */
    zones?: boolean;
    onchange: (value: number) => void;
  }
  let { value, label, muted = false, bars = 1, read, zones = false, onchange }: Props = $props();

  const percent = (db: number) => `${meterHeight(db) * 100}%`;
  let meter: HTMLElement;

  // Written straight to the elements: a mix has many faders, each moving every frame.
  onMount(() => {
    const rows = [...meter.children] as HTMLElement[];
    let levels = rows.map(() => SILENT_METER);
    let last = performance.now();
    let frame = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const seconds = Math.min(0.25, Math.max(0, t - last) / 1000);
      last = t;
      const peaks = read();
      levels = levels.map((bar, i) => {
        const peak = peaks[i] ?? 0;
        // Nothing to redraw once it has fallen to the bottom.
        if (peak === 0 && bar.held <= METER_MIN_DB) return bar;
        const next = meterStep(bar, peak, seconds);
        rows[i].style.setProperty('--level', percent(next.level));
        rows[i].style.setProperty('--held', percent(next.held));
        return next;
      });
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<div
  class={['fader', { muted, zones }]}
  style="--value: {value / 100}; --amber: {percent(METER_ZONES.amber)}; --red: {percent(METER_ZONES.red)}"
>
  <div class="well" aria-hidden="true">
    <div class="set"></div>
    <div class="meter" bind:this={meter}>
      {#each { length: bars }, i (i)}
        <div class="bar"><div class="lit"></div><div class="held"></div></div>
      {/each}
    </div>
  </div>
  <input
    type="range"
    min="0"
    max="100"
    {value}
    aria-label={label}
    oninput={(e) => onchange(+e.currentTarget.value)}
  />
  <!-- Drawn apart from the input's own (invisible) thumb, so it can open without moving the value. -->
  <div class="cap" aria-hidden="true">
    <div class="side left"><div class="grip"></div></div>
    <div class="spine"></div>
    <div class="side right"><div class="grip"></div></div>
  </div>
</div>

<style>
  .fader {
    /* The cap when open, which is also the thumb to grab; closed, only the spine shows. */
    --cap: 1.25rem;
    --spine: 6px;
    --colour: var(--cat, var(--accent));
    /* Moulded plastic, lit from the top left: charcoal on the light theme, silver on the dark one. */
    --slope-lit: #85858b;
    --slope-shade: #0c0c0e;
    --grip-edge: #55555b;
    --grip-dip: #222225;
    --grip-rise: #4b4b51;
    --ridge: rgb(0 0 0 / 0.45);
    --line: #ffffff;
    --shine: rgb(255 255 255 / 0.4);
    position: relative;
    flex: 1;
    min-width: 0;
    height: var(--control, 2.25rem);
  }
  .fader.zones {
    --cap: 1.5rem;
    --spine: 8px;
  }
  @media (prefers-color-scheme: dark) {
    .fader {
      --slope-lit: #ffffff;
      --slope-shade: #55555a;
      --grip-edge: #d2d2d6;
      --grip-dip: #98989e;
      --grip-rise: #e2e2e6;
      --ridge: rgb(0 0 0 / 0.28);
      --line: #1b1b1d;
      --shine: #ffffff;
    }
  }
  .fader.muted {
    opacity: 0.5;
  }
  /* The track: a sunken slot, a little lower than the cap. */
  .well {
    position: absolute;
    inset: 0.2rem 0;
    overflow: hidden;
    border-radius: 0.3rem;
    background: var(--surface-1);
    box-shadow:
      inset 0 0 0 1px var(--border),
      inset 0 2px 4px rgb(0 0 0 / 0.2);
  }
  /* Up to the cap, faintly, so the setting also reads while nothing plays. */
  .set {
    position: absolute;
    inset: 1px auto 1px 1px;
    width: calc(var(--cap) / 2 + (100% - var(--cap)) * var(--value));
    background: color-mix(in srgb, var(--colour) 20%, transparent);
  }
  /* It would muddy the colours of the unlit lamps. */
  .zones .set {
    display: none;
  }
  .meter {
    position: absolute;
    inset: 0.25rem;
    display: grid;
    gap: 2px;
  }
  .bar {
    position: relative;
    --level: 0%;
    --held: 0%;
  }
  /* The colours stay put; the level uncovers them from the left, in segments. */
  .lit {
    position: absolute;
    inset: 0;
    background: var(--colour);
    clip-path: inset(0 calc(100% - var(--level)) 0 0);
  }
  .lit,
  .zones .bar::before {
    mask: repeating-linear-gradient(to right, #000 0 3px, transparent 3px 4px);
  }
  /* The lamps that are off, showing dimly through the plastic. */
  .zones .bar::before {
    content: '';
    position: absolute;
    inset: 0;
    opacity: 0.25;
  }
  .zones .bar::before,
  .zones .lit,
  .zones .held {
    background: linear-gradient(
      to right,
      var(--good) var(--amber),
      var(--warning) var(--amber) var(--red),
      var(--critical) var(--red)
    );
  }
  /* Gone at the bottom of the scale, where the clip leaves it no width. */
  .held {
    position: absolute;
    inset: 0;
    background: var(--text-primary);
    clip-path: inset(0 calc(100% - var(--held)) 0 max(0%, calc(var(--held) - 3px)));
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    appearance: none;
    background: transparent;
    cursor: pointer;
    /* Sideways moves the cap; up and down still scrolls the page. */
    touch-action: pan-y;
  }
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    border-radius: 0.3rem;
  }
  input::-webkit-slider-runnable-track {
    height: 100%;
    background: transparent;
  }
  input::-moz-range-track {
    height: 100%;
    background: transparent;
  }
  /* Only there to be grabbed; .cap is what is seen. The two rules have to be separate: a
     browser drops a rule with a selector it does not know. */
  input::-webkit-slider-thumb {
    appearance: none;
    width: var(--cap);
    height: 100%;
    border: none;
    background: transparent;
    box-shadow: none;
  }
  input::-moz-range-thumb {
    width: var(--cap);
    height: var(--control, 2.25rem);
    border: none;
    background: transparent;
    box-shadow: none;
  }
  /* A spine with a grip folded away behind it on each side. In use the grips slide out, so
     the cap is easy to hold; left alone they slide back, so it hides little of the meter. */
  .cap {
    position: absolute;
    inset-block: 0;
    left: calc((100% - var(--cap)) * var(--value));
    width: var(--cap);
    display: grid;
    grid-template-columns: 1fr var(--spine) 1fr;
    filter: drop-shadow(0 0 0.5px rgb(0 0 0 / 0.8)) drop-shadow(1px 2px 2px rgb(0 0 0 / 0.45));
    pointer-events: none;
    transition: scale 0.06s ease-out;
  }
  .spine {
    border-radius: 2px;
    background:
      linear-gradient(to right, transparent calc(50% - 1px), var(--line) 0 calc(50% + 1px), transparent 0),
      linear-gradient(to right, var(--slope-lit), var(--grip-edge) 35% 65%, var(--slope-shade));
    box-shadow:
      inset 0 1px 0 var(--shine),
      inset 0 -1px 0 rgb(0 0 0 / 0.5);
  }
  .side {
    position: relative;
    /* Slightly lower than the spine, as it slides out from behind it. */
    margin-block: 1px;
  }
  /* Cut off only at the spine, which the grips disappear behind. */
  .left {
    clip-path: inset(-4px 0 -4px -4px);
  }
  .right {
    clip-path: inset(-4px -4px -4px 0);
  }
  /* 3px longer than the gap, so no gap opens at the spine when they overshoot. */
  .grip {
    position: absolute;
    inset-block: 0;
    width: calc(100% + 3px);
    box-shadow:
      inset 0 1px 0 var(--shine),
      inset 0 -1px 0 rgb(0 0 0 / 0.5);
    /* Closing waits a moment, then is drawn in. */
    transition: translate 0.1s cubic-bezier(0.5, 0, 0.8, 0.6) 0.1s;
  }
  .left .grip {
    left: 0;
    border-radius: 3px 0 0 3px;
    background:
      linear-gradient(rgb(255 255 255 / 0.2), transparent 18% 75%, rgb(0 0 0 / 0.35)),
      linear-gradient(to right, transparent 3px, var(--ridge) 0 4px, transparent 0 5px, var(--ridge) 0 6px, transparent 0),
      linear-gradient(to right, var(--slope-lit), var(--grip-edge) 3px, var(--grip-dip));
    translate: 100%;
  }
  .right .grip {
    right: 0;
    border-radius: 0 3px 3px 0;
    background:
      linear-gradient(rgb(255 255 255 / 0.2), transparent 18% 75%, rgb(0 0 0 / 0.35)),
      linear-gradient(to left, transparent 3px, var(--ridge) 0 4px, transparent 0 5px, var(--ridge) 0 6px, transparent 0),
      linear-gradient(to left, var(--slope-shade), var(--grip-dip) 3px, var(--grip-edge) 3px, var(--grip-rise));
    translate: -100%;
  }
  /* Sprung: they shoot out a little too far and settle. */
  input:is(:active, :focus-visible) ~ .cap .grip {
    translate: 0;
    transition: translate 0.12s cubic-bezier(0.3, 1.7, 0.5, 1);
  }
  @media (hover: hover) {
    input:hover ~ .cap .grip {
      translate: 0;
      transition: translate 0.12s cubic-bezier(0.3, 1.7, 0.5, 1);
    }
  }
  /* Held: pushed down towards the track, with its line lit. */
  input:active ~ .cap {
    --line: var(--colour);
    scale: 0.95;
    filter: drop-shadow(0 0 0.5px rgb(0 0 0 / 0.8)) drop-shadow(0 1px 1px rgb(0 0 0 / 0.5));
  }
  @media (prefers-reduced-motion: reduce) {
    .cap,
    .grip,
    input ~ .cap .grip {
      transition: none !important;
    }
  }
</style>
