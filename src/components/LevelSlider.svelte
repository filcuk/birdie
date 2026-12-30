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
</div>

<style>
  .fader {
    --cap: 0.8rem;
    --colour: var(--cat, var(--accent));
    position: relative;
    flex: 1;
    min-width: 0;
    height: var(--control, 2.25rem);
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
  /* The cap, with a line across its middle like on a mixing desk. The two rules have to be
     separate: a browser drops a rule with a selector it does not know. */
  input::-webkit-slider-thumb {
    appearance: none;
    box-sizing: border-box;
    width: var(--cap);
    height: 100%;
    border: none;
    border-radius: 0.2rem;
    background: linear-gradient(to right, transparent calc(50% - 1px), var(--surface-1) 0 calc(50% + 1px), transparent 0)
      var(--text-primary);
    box-shadow:
      0 0 0 1px var(--surface-1),
      0 1px 4px rgb(0 0 0 / 0.5);
    transition: box-shadow 0.12s ease-out;
  }
  input::-moz-range-thumb {
    box-sizing: border-box;
    width: var(--cap);
    height: var(--control, 2.25rem);
    border: none;
    border-radius: 0.2rem;
    background: linear-gradient(to right, transparent calc(50% - 1px), var(--surface-1) 0 calc(50% + 1px), transparent 0)
      var(--text-primary);
    box-shadow:
      0 0 0 1px var(--surface-1),
      0 1px 4px rgb(0 0 0 / 0.5);
    transition: box-shadow 0.12s ease-out;
  }
  @media (hover: hover) {
    input:hover::-webkit-slider-thumb {
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--colour) 60%, transparent);
    }
    input:hover::-moz-range-thumb {
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--colour) 60%, transparent);
    }
  }
  input:active::-webkit-slider-thumb {
    box-shadow: 0 0 0 3px var(--colour);
  }
  input:active::-moz-range-thumb {
    box-shadow: 0 0 0 3px var(--colour);
  }
</style>
