<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    BANDS,
    columns,
    db,
    formatDb,
    formatHz,
    formatTime,
    frequencyAt,
    levelAt,
    levelTop,
    pan,
    within,
    zoom,
    type Band,
    type FreqScale,
    type Span,
    type Spectrogram,
    type WaveScale,
  } from '../../lib/dsp';
  import { deck } from '../../lib/deck.svelte';
  import { colours } from '../../lib/theme.svelte';
  import { loadTrack, spectrumOf, type Track } from '../../lib/tracks';
  import Overview from './Overview.svelte';
  import Plot from './Plot.svelte';
  import SpecCanvas from './SpecCanvas.svelte';
  import TimeAxis from './TimeAxis.svelte';
  import WaveCanvas from './WaveCanvas.svelte';

  /** One sound, to look at and listen to closely: waveform, spectrogram, loops, bands and speed. */
  let { src, name }: { src: string; name: string } = $props();

  const uid = $props.id();
  const WAVE = 180;
  const SPEC = 260;
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  const RANGES = [60, 80, 100, 120];

  let track = $state.raw<Track | null>(null);
  let spec = $state.raw<Spectrogram | null>(null);
  let error = $state('');
  let span = $state.raw<Span>({ start: 0, end: 1 });
  let waveScale = $state<WaveScale>('linear');
  let freqScale = $state<FreqScale>('log');
  let range = $state(80);

  // Another version of the same sound keeps the stretch in view, so the same moment can be heard in both.
  $effect(() => {
    const url = src;
    let gone = false;
    error = '';
    loadTrack(url)
      .then((t) => {
        if (gone) return;
        const keep = track !== null && span.end <= t.duration;
        track = t;
        if (!keep) span = { start: 0, end: t.duration };
        deck.use(t);
      })
      .catch(() => {
        if (!gone) error = 'This sound could not be loaded.';
      });
    return () => {
      gone = true;
    };
  });

  $effect(() => {
    const t = track;
    const scale = freqScale;
    if (!t) return;
    let gone = false;
    spectrumOf(t, scale)
      .then((s) => {
        if (!gone) spec = s;
      })
      .catch(() => {
        if (!gone) error = 'The spectrogram could not be worked out.';
      });
    return () => {
      gone = true;
    };
  });

  const mine = $derived(track !== null && deck.track === track);
  const position = $derived(mine ? deck.position : 0);
  const playing = $derived(mine && deck.playing);
  const loop = $derived(mine ? deck.loop : null);

  // Zoomed in, the view pages along with the playhead.
  $effect(() => {
    const p = position;
    if (!playing || !track) return;
    const view = untrack(() => span);
    const length = view.end - view.start;
    if (p > view.end || p < view.start) span = within({ start: p - length * 0.05, end: p + length * 0.95 }, track.duration);
  });

  onDestroy(() => deck.pause());

  const zoomBy = (factor: number, anchor = (span.start + span.end) / 2) => {
    if (track) span = zoom(span, factor, anchor, track.duration);
  };
  const panBy = (seconds: number) => {
    if (track) span = pan(span, seconds, track.duration);
  };
  const fit = () => {
    if (track) span = { start: 0, end: track.duration };
  };
  function zoomToLoop() {
    if (!loop || !track) return;
    const pad = (loop[1] - loop[0]) * 0.05;
    span = within({ start: loop[0] - pad, end: loop[1] + pad }, track.duration);
  }
  function jumpToPeak() {
    if (!track) return;
    const at = track.summary.peakAt;
    if (at < span.start || at > span.end) span = within({ start: at - (span.end - span.start) / 2, end: at + (span.end - span.start) / 2 }, track.duration);
    deck.seek(at);
  }

  function readWave(seconds: number, _fraction: number, width: number): string[] {
    const t = track!;
    const from = seconds * t.sampleRate;
    const [lo, hi, rms] = columns(t.samples, from, from + Math.max(1, ((span.end - span.start) / width) * t.sampleRate), 1);
    return [`${formatDb(db(Math.max(-lo, hi)))} peak`, `${formatDb(db(rms))} RMS`, formatTime(seconds)];
  }

  function readSpec(seconds: number, fraction: number): string[] {
    if (!spec) return [];
    return [formatDb(levelAt(spec, seconds, fraction)), formatHz(frequencyAt(fraction, spec.scale, spec.fMin, spec.fMax)), formatTime(seconds)];
  }

  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea, button, a')) return;
    if (e.key === ' ') deck.toggle();
    else if (e.key === '+' || e.key === '=') zoomBy(0.5, position);
    else if (e.key === '-') zoomBy(2, position);
    else if (e.key === '0') fit();
    else if (e.key === 'Escape' && loop) deck.setLoop(null);
    else return;
    e.preventDefault();
  }

  const top = $derived(spec ? levelTop(spec) : 0);
  const gradient = $derived(`linear-gradient(to right, ${colours().spectrum.join(', ')})`);
  const bands = Object.entries(BANDS) as [Band, (typeof BANDS)[Band]][];
</script>

<svelte:window onkeydown={key} />

<section class="viewer card" aria-label={`${name}, waveform and spectrogram`}>
  {#if error}
    <p class="warn">{error}</p>
  {:else if !track}
    <p class="soft">Loading the sound…</p>
  {:else}
    <div class="bar">
      <button class="tool primary" onclick={() => (mine ? deck.toggle() : (deck.use(track!), deck.play()))}>{playing ? 'Pause' : 'Play'}</button>
      <span class="time">{formatTime(position)} of {formatTime(track.duration)}</span>
      <fieldset class="seg">
        <legend class="small soft">Listen to</legend>
        {#each bands as [id, { label, from, to }] (id)}
          <label title={from || to ? `${from ? formatHz(from) : '0 Hz'} to ${to ? formatHz(to) : 'the top'}` : 'All frequencies'}>
            <input type="radio" name={`${uid}-band`} checked={deck.band === id} onchange={() => deck.setBand(id)} />
            <span>{label}</span>
          </label>
        {/each}
      </fieldset>
      <label class="pick">
        <span class="small soft">Speed, pitch follows</span>
        <select value={deck.speed} onchange={(e) => deck.setSpeed(Number(e.currentTarget.value))}>
          {#each SPEEDS as s (s)}<option value={s}>{s}×</option>{/each}
        </select>
      </label>
    </div>

    <div class="bar">
      <button class="tool" onclick={() => zoomBy(0.5)} aria-label="Zoom in">Zoom in</button>
      <button class="tool" onclick={() => zoomBy(2)} aria-label="Zoom out">Zoom out</button>
      <button class="tool" onclick={fit}>Whole sound</button>
      {#if loop}
        <span>Looping {formatTime(loop[0])} to {formatTime(loop[1])} ({formatTime(loop[1] - loop[0])})</span>
        <button class="tool" onclick={zoomToLoop}>Zoom to loop</button>
        <button class="tool" onclick={() => deck.setLoop(null)}>Stop looping</button>
      {:else}
        <span class="small soft">Drag across the sound to loop a stretch.</span>
      {/if}
    </div>

    <Overview {track} {span} {position} onspan={(s) => (span = s)} />

    <h3 class="lane">Waveform</h3>
    <Plot
      label="Waveform; the arrow keys move the playhead"
      {span}
      duration={track.duration}
      {position}
      {loop}
      height={WAVE}
      read={readWave}
      onseek={(t) => (mine ? deck.seek(t) : (deck.use(track!), deck.seek(t)))}
      onloop={(l) => (deck.use(track!), deck.setLoop(l))}
      onzoom={zoomBy}
      onpan={panBy}
    >
      <WaveCanvas {track} {span} height={WAVE} scale={waveScale} />
    </Plot>
    <TimeAxis {span} />

    <h3 class="lane">Spectrogram</h3>
    <Plot
      label="Spectrogram; the arrow keys move the playhead"
      {span}
      duration={track.duration}
      {position}
      {loop}
      height={SPEC}
      read={readSpec}
      onseek={(t) => (mine ? deck.seek(t) : (deck.use(track!), deck.seek(t)))}
      onloop={(l) => (deck.use(track!), deck.setLoop(l))}
      onzoom={zoomBy}
      onpan={panBy}
    >
      {#if spec}
        <SpecCanvas {spec} {span} height={SPEC} {range} band={deck.band} />
      {:else}
        <p class="soft wait">Working out the spectrogram…</p>
      {/if}
    </Plot>
    <TimeAxis {span} />

    <div class="bar">
      <fieldset class="seg">
        <legend class="small soft">Waveform</legend>
        <label><input type="radio" name={`${uid}-wave`} bind:group={waveScale} value="linear" /><span>Amplitude</span></label>
        <label><input type="radio" name={`${uid}-wave`} bind:group={waveScale} value="db" /><span>Decibels</span></label>
      </fieldset>
      <fieldset class="seg">
        <legend class="small soft">Frequencies</legend>
        <label><input type="radio" name={`${uid}-freq`} bind:group={freqScale} value="log" /><span>Octaves</span></label>
        <label><input type="radio" name={`${uid}-freq`} bind:group={freqScale} value="linear" /><span>Even</span></label>
      </fieldset>
      <label class="pick">
        <span class="small soft">Colour range</span>
        <select bind:value={range}>
          {#each RANGES as r (r)}<option value={r}>{r} dB</option>{/each}
        </select>
      </label>
      {#if spec}
        <div class="legend small" aria-label={`Spectrogram colours from ${formatDb(top - range, 0)} to ${formatDb(top, 0)}`}>
          <span>{formatDb(top - range, 0)}</span>
          <span class="ramp" style:background={gradient}></span>
          <span>{formatDb(top, 0)}</span>
        </div>
      {/if}
    </div>

    <p class="small">
      {formatTime(track.duration, 1)} long. Peak {formatDb(db(track.summary.peak))} at {formatTime(track.summary.peakAt)}, average (RMS) {formatDb(db(track.summary.rms))}.
      <button onclick={jumpToPeak}>Jump to the peak</button>
    </p>
    <p class="small soft">
      Click to jump, drag to loop a stretch, Ctrl + scroll or pinch to zoom, Shift + scroll to move along. Keys: Space plays and pauses, + and − zoom, 0 shows the whole sound, Esc stops looping, the arrows move the playhead.
    </p>
  {/if}
</section>

<style>
  .viewer {
    display: grid;
    gap: 0.4rem;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  .time {
    font-variant-numeric: tabular-nums;
    min-width: 9rem;
  }

  .lane {
    font-size: 0.95rem;
    margin-top: 0.4rem;
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  legend {
    float: left;
    margin-right: 0.35rem;
  }

  .seg label {
    position: relative;
  }

  .seg input {
    position: absolute;
    opacity: 0;
  }

  .seg span,
  .tool {
    display: inline-block;
    min-height: 2rem;
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--card);
    text-decoration: none;
    cursor: pointer;
  }

  .seg input:checked + span,
  .tool.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  .tool.primary {
    min-width: 5.5rem;
    font-weight: 600;
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  select {
    font: inherit;
    color: inherit;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    min-height: 2rem;
    padding: 0 0.3rem;
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .ramp {
    display: inline-block;
    width: 8rem;
    height: 0.7rem;
    border: 1px solid var(--line);
    border-radius: 3px;
  }

  .wait {
    padding: 1rem;
  }
</style>
