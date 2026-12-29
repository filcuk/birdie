<script lang="ts">
  import { formatTime, timeTicks, xOf, type Span } from '../../lib/dsp';

  /** Seconds along the visible stretch. */
  let { span }: { span: Span } = $props();

  let width = $state(0);
  const marks = $derived.by(() => {
    const { ticks, decimals } = timeTicks(span, width);
    return ticks.map((t) => ({ t, x: xOf(span, t, width), label: formatTime(t, decimals) }));
  });
</script>

<div class="axis small soft" bind:clientWidth={width} aria-hidden="true">
  {#each marks as { t, x, label } (t)}
    <span style:left={`${x}px`} class={{ start: x < 30, end: x > width - 30 }}>{label}</span>
  {/each}
</div>

<style>
  .axis {
    position: relative;
    height: 1.5rem;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  span {
    position: absolute;
    top: 0.3rem;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  span.start {
    transform: none;
  }

  span.end {
    transform: translateX(-100%);
  }

  span::before {
    content: '';
    position: absolute;
    top: -0.3rem;
    left: 50%;
    width: 1px;
    height: 0.25rem;
    background: var(--line);
  }

  span.start::before {
    left: 0;
  }

  span.end::before {
    left: 100%;
  }
</style>
