<script lang="ts">
  import {
    columns,
    db,
    formatDb,
    formatHz,
    formatTime,
    frequencyAt,
    levelAt,
    type Band,
    type Span,
    type Spectrogram,
    type WaveScale,
  } from '../../lib/dsp';
  import type { Track } from '../../lib/tracks';
  import Plot from './Plot.svelte';
  import SpecCanvas from './SpecCanvas.svelte';
  import TimeAxis from './TimeAxis.svelte';
  import WaveCanvas from './WaveCanvas.svelte';

  /** One sound in the viewer's stack: its waveform and spectrogram on the shared time line. */
  let {
    label,
    colour,
    number,
    track,
    spec,
    error,
    active,
    many,
    gain,
    span,
    duration,
    position,
    loop,
    cursor,
    waveScale,
    range,
    band,
    showSpec,
    spikes,
    pins = [],
    onspike,
    onseek,
    onloop,
    onzoom,
    onpan,
    onhover,
    onremove,
  }: {
    label: string;
    colour: string;
    /** Its key for switching to it, 1 to 4. */
    number: number;
    track: Track | null;
    spec: Spectrogram | null;
    error: string;
    active: boolean;
    /** Whether it is one of several. */
    many: boolean;
    /** Gain applied to match the others, dB. */
    gain: number;
    span: Span;
    duration: number;
    position: number;
    loop: [number, number] | null;
    cursor: number | null;
    waveScale: WaveScale;
    range: number;
    band: Band;
    showSpec: boolean;
    /** When the critic's spikes start, once measured. */
    spikes: number[] | null;
    /** Notes pinned to this sound, numbered as in the list under the lanes. */
    pins?: { at: number; end?: number; n: number }[];
    /** Jumps to the next spike after the playhead. */
    onspike: () => void;
    onseek: (seconds: number) => void;
    onloop: (loop: [number, number]) => void;
    onzoom: (factor: number, anchor: number) => void;
    onpan: (seconds: number) => void;
    onhover: (seconds: number | null) => void;
    onremove?: () => void;
  } = $props();

  const wave = $derived(many ? 110 : 180);
  const tall = $derived(many ? 170 : 260);

  function readWave(seconds: number, _fraction: number, width: number): string[] {
    if (!track || seconds > track.duration) return ['After the end', formatTime(seconds)];
    const from = seconds * track.sampleRate;
    const [lo, hi, rms] = columns(track.samples, from, from + Math.max(1, ((span.end - span.start) / width) * track.sampleRate), 1);
    return [`${formatDb(db(Math.max(-lo, hi)))} peak`, `${formatDb(db(rms))} RMS`, formatTime(seconds)];
  }

  function readSpec(seconds: number, fraction: number): string[] {
    if (!spec || (track && seconds > track.duration)) return [];
    return [formatDb(levelAt(spec, seconds, fraction)), formatHz(frequencyAt(fraction, spec.scale, spec.fMin, spec.fMax)), formatTime(seconds)];
  }
</script>

<section class={['lane', { active: active && many }]} aria-label={label}>
  <div class="top">
    <h3>
      {#if many}<span class="swatch" style:background={colour}></span>{/if}
      {label}
      {#if many}<span class="small soft">({number})</span>{/if}
    </h3>
    {#if many && active}<span class="small listening">Listening</span>{/if}
    {#if track && track.duration < duration - 0.05}<span class="small soft">{formatTime(track.duration, 1)} long</span>{/if}
    {#if many && gain !== 0}<span class="small soft">{gain > 0 ? '+' : ''}{formatDb(gain)} to match</span>{/if}
    {#if spikes}
      <span class="small">
        {spikes.length === 1 ? '1 spike' : `${spikes.length} spikes`}{#if spikes.length}, <button class="small" onclick={onspike}>next</button>{/if}
      </span>
    {/if}
    {#if onremove}<button class="small" onclick={onremove}>Remove</button>{/if}
  </div>

  {#if error}
    <p class="warn">{error}</p>
  {:else if !track}
    <p class="soft wait" style:height={`${wave}px`}>Loading…</p>
  {:else}
    <Plot
      label={`${label}, waveform; the arrow keys move the playhead`}
      {span}
      {duration}
      {position}
      {loop}
      height={wave}
      read={readWave}
      {onseek}
      {onloop}
      {onzoom}
      {onpan}
      {cursor}
      {onhover}
      marks={spikes ?? []}
      {pins}
    >
      <WaveCanvas {track} {span} height={wave} scale={waveScale} />
    </Plot>
    {#if showSpec}
      <Plot
        label={`${label}, spectrogram; the arrow keys move the playhead`}
        {span}
        {duration}
        {position}
        {loop}
        height={tall}
        read={readSpec}
        {onseek}
        {onloop}
        {onzoom}
        {onpan}
        {cursor}
        {onhover}
      >
        {#if spec}
          <SpecCanvas {spec} {span} height={tall} {range} {band} />
        {:else}
          <p class="soft wait">Working out the spectrogram…</p>
        {/if}
      </Plot>
    {/if}
    <TimeAxis {span} />
  {/if}
</section>

<style>
  .lane {
    display: grid;
    gap: 0.3rem;
    padding-left: 0.6rem;
    border-left: 3px solid transparent;
  }

  .lane.active {
    border-left-color: var(--accent);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.8rem;
    margin-top: 0.4rem;
  }

  h3 {
    font-size: 0.95rem;
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
  }

  .swatch {
    display: inline-block;
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 3px;
    align-self: center;
  }

  .listening {
    font-weight: 600;
  }

  .wait {
    margin: 0;
    padding: 1rem;
  }
</style>
