<script lang="ts">
  // Volume fader with a level meter in its track: the cap sets the volume, the lit
  // segments behind it show how loud it is now, and a line sticks at the latest peak.
  // The meter has its own fixed dB scale, the same on every fader, so they compare.
  import { onMount } from 'svelte';
  import { devicePixelRatio } from 'svelte/reactivity/window';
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
  style="--value: {value / 100}; --dot: {1 / (devicePixelRatio.current ?? 1)}px; --amber: {percent(METER_ZONES.amber)}; --red: {percent(METER_ZONES.red)}"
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
  <!-- Drawn apart from the input's own (invisible) thumb, which is wider and so easier to hit. -->
  <div class="cap" aria-hidden="true">
    <div class="key"></div>
  </div>
</div>

<style>
  .fader {
    /* The thumb to grab, wider than the cap that is seen (--slim), for fingers. */
    --cap: 1.25rem;
    --slim: 0.5rem;
    --colour: var(--cat, var(--accent));
    --line: var(--surface-1);
    /* How strongly the track is sunk and its glass shines. */
    --depth: 10%;
    --lip: 1;
    --gloss: 0.3;
    --rim: 0.12;
    --shade: 0.3;
    --shine: 0.7;
    position: relative;
    flex: 1;
    min-width: 0;
    height: var(--control, 2.25rem);
  }
  /* Fainter over two bars, or the upper one would look paler than the lower. */
  .fader.zones {
    --gloss: 0.1;
  }
  @media (prefers-color-scheme: dark) {
    .fader {
      --depth: 45%;
      --lip: 0.1;
      --gloss: 0.09;
      --rim: 0.4;
      --shade: 0.6;
      --shine: 0.14;
    }
    .fader.zones {
      --gloss: 0.05;
    }
  }
  .fader.zones {
    --cap: 1.5rem;
    --slim: 0.6rem;
  }
  .fader.muted {
    opacity: 0.5;
  }
  /* The track: a window set into the card, with the meter behind its glass. The edge above
     casts a shadow into it and the lip below catches the light. Clearly lower than the cap. */
  .well {
    position: absolute;
    /* Whole pixels, here and for the meter: fractions round differently from card to card and
       leave the bars a pixel off centre. */
    inset: round(18%, 1px) 0;
    overflow: hidden;
    border-radius: 0.35rem;
    background: linear-gradient(color-mix(in srgb, var(--surface-3), #000 var(--depth)), var(--surface-3));
    box-shadow: 0 1px 0 rgb(255 255 255 / var(--lip));
  }
  /* The glass, over the meter: the shadow at the top, a soft reflection and a bright bottom edge. */
  .well::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(
      rgb(255 255 255 / var(--gloss)),
      rgb(255 255 255 / calc(var(--gloss) * 0.35)) 48%,
      transparent 52%
    );
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / var(--rim)),
      inset 0 2px 3px rgb(0 0 0 / var(--shade)),
      inset 0 -2px 1px -1px rgb(255 255 255 / var(--shine));
  }
  /* Up to the cap, faintly, so the setting also reads while nothing plays. */
  .set {
    position: absolute;
    inset: 0 auto 0 0;
    width: calc(var(--cap) / 2 + (100% - var(--cap)) * var(--value));
    background: color-mix(in srgb, var(--colour) 20%, transparent);
  }
  /* It would muddy the colours of the unlit lamps. */
  .zones .set {
    display: none;
  }
  .meter {
    position: absolute;
    /* A pixel low: the shadow narrows the gap above, and the lip widens the one below. */
    inset: 4px 4px 2px;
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
    mask: repeating-linear-gradient(to right, #000 0 4px, transparent 4px 6px);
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
  /* One plain cap with a line, slim so it hides little of the meter. It is centred in the
     thumb's width, so the two stay together. Its place and width are whole pixels of the
     screen (--dot), or its edges would round differently from one volume to the next and
     it would change width. */
  .cap {
    position: absolute;
    inset-block: 0;
    left: round((100% - var(--cap)) * var(--value), var(--dot));
    width: var(--cap);
    display: grid;
    justify-items: start;
    pointer-events: none;
  }
  .key {
    width: round(var(--slim), var(--dot));
    margin-left: round((var(--cap) - var(--slim)) / 2, var(--dot));
    border-radius: 0.25rem;
    background:
      linear-gradient(var(--line), var(--line)) center / 2px 50% no-repeat,
      linear-gradient(rgb(255 255 255 / 0.18), transparent 40%, rgb(0 0 0 / 0.12)),
      var(--text-primary);
    /* The ring parts it from the lit meter. */
    box-shadow:
      0 0 0 1.5px var(--surface-1),
      0 2px 4px 1px rgb(0 0 0 / 0.35);
    transition: box-shadow 0.15s ease-out;
  }
  /* Held: pressed down towards the track (a shorter shadow), with its line lit. */
  input:active ~ .cap .key {
    --line: var(--colour);
    box-shadow:
      0 0 0 1.5px var(--surface-1),
      0 1px 2px 1px rgb(0 0 0 / 0.35);
  }
  @media (prefers-reduced-motion: reduce) {
    .key {
      transition: none;
    }
  }
</style>
