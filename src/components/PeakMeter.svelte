<script lang="ts">
  // Peak meter for the whole mix: a bar per ear and a line that sticks at the
  // latest peak for a moment. Red is where the peak guard steps in.
  import { onMount } from 'svelte';
  import { player } from '../state/player.svelte';
  import { METER_MAX_DB, METER_MIN_DB, METER_ZONES, meterHeight, meterStep, SILENT_METER } from './visualiser';

  let bars = $state.raw([SILENT_METER, SILENT_METER]);

  onMount(() => {
    let last = performance.now();
    let frame = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const seconds = Math.min(0.25, Math.max(0, t - last) / 1000);
      last = t;
      const peaks = player.engine.peaks();
      // Nothing to redraw once a paused meter has fallen to the bottom.
      if (peaks.every((p) => p === 0) && bars.every((b) => b.held <= METER_MIN_DB)) return;
      bars = bars.map((b, i) => meterStep(b, peaks[i], seconds));
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });

  const percent = (db: number) => `${meterHeight(db) * 100}%`;
</script>

<div
  class="meter"
  role="img"
  aria-label="Peak level of the whole mix, {METER_MIN_DB} to {METER_MAX_DB} dB"
  style="--amber: {percent(METER_ZONES.amber)}; --red: {percent(METER_ZONES.red)}"
>
  <div class="scale">
    {#each bars as bar, i (i)}
      <div class="bar">
        <div class="fill" style="clip-path: inset({100 - meterHeight(bar.level) * 100}% 0 0 0)"></div>
        {#if bar.held > METER_MIN_DB}
          <div
            class={['hold', { amber: bar.held >= METER_ZONES.amber, red: bar.held >= METER_ZONES.red }]}
            style="bottom: min({percent(bar.held)}, 100% - 2px)"
          ></div>
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .meter {
    --good: #0aac23;
    --warning: #fbb315;
    --critical: #dc3c3d;
  }
  .scale {
    display: flex;
    gap: 2px;
    height: 7rem;
  }
  .bar {
    position: relative;
    width: 0.55rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--surface-3);
  }
  /* The zones stay put; the level uncovers them from the bottom. */
  .fill {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to top,
      var(--good) var(--amber),
      var(--warning) var(--amber) var(--red),
      var(--critical) var(--red)
    );
  }
  .hold {
    position: absolute;
    inset-inline: 0;
    height: 2px;
    background: var(--good);
  }
  .hold.amber {
    background: var(--warning);
  }
  .hold.red {
    background: var(--critical);
  }
</style>
