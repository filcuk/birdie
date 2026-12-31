<script module lang="ts">
  export interface LaneSource {
    key: string;
    url: string;
    label: string;
    /** Colour slot, kept while the sound is shown. */
    slot: number;
    /** Checked as single calls, with air noise under them. */
    call: boolean;
    /** The judge's scores, for a version from a round. */
    score?: Score;
  }

  export interface ReferenceSet {
    /** The kind of real recording the sound is measured against. */
    kind: string;
    /** The critic's ranges, when it has measured the kind. */
    ranges: Partial<Record<CheckName, [number, number]>> | null;
    files: { file: string; url: string }[];
  }
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { rangesOf, type Analysis, type CheckName, type Measures } from '../../lib/critic';
  import type { Score } from '../../lib/model';
  import {
    averageSpectrum,
    BANDS,
    db,
    formatDb,
    formatHz,
    formatTime,
    levelTop,
    matchGains,
    pan,
    rowFrequencies,
    smoothSpectrum,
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
  import { analysisOf, loadTrack, spectrumOf, type Track } from '../../lib/tracks';
  import { pinsOf, type PlacedPin } from '../../lib/collab';
  import { lab } from '../../lib/lab.svelte';
  import { latestRound } from '../../lib/model';
  import type { Moment } from '../../lib/route';
  import Pins, { type ShownPin } from './Pins.svelte';
  import Checks from './Checks.svelte';
  import Lane from './Lane.svelte';
  import Overview from './Overview.svelte';
  import SpectrumChart, { type SpectrumLine } from './SpectrumChart.svelte';
  import TimeAxis from './TimeAxis.svelte';
  import TimeChart, { type TimeLine } from './TimeChart.svelte';

  /**
   * Sounds to look at and listen to closely, stacked on one time line: waveforms, spectrograms,
   * loops, bands and speed, switching between them at the same moment, matched in loudness, and
   * their average spectra on one chart; measured over time, and checked as the critic checks
   * against real recordings.
   */
  let {
    sources,
    reference = null,
    onremove,
    sound,
    moment,
    brief = false,
  }: {
    sources: LaneSource[];
    reference?: ReferenceSet | null;
    onremove?: (key: string) => void;
    /** The sound shown, for its pinned notes. */
    sound: string;
    /** A moment or stretch to start at. */
    moment?: Moment;
    /** Charts, checks and levels folded away, to keep what follows it near. */
    brief?: boolean;
  } = $props();

  const uid = $props.id();
  let more = $state(untrack(() => !brief));
  let box: HTMLElement;
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
  const RANGES = [60, 80, 100, 120];

  let tracks = $state.raw<Record<string, Track>>({});
  let errors = $state.raw<Record<string, string>>({});
  let specs = $state.raw<Record<string, Spectrogram>>({});
  let span = $state.raw<Span>({ start: 0, end: 1 });
  let chosen = $state('');
  let previous = $state('');
  let match = $state(true);
  let cursor = $state<number | null>(null);
  let showSpecs = $state(true);
  let waveScale = $state<WaveScale>('linear');
  let freqScale = $state<FreqScale>('log');
  let range = $state(80);
  let over = $state<'whole' | 'view' | 'loop'>('whole');
  let analyses = $state.raw<Record<string, Analysis>>({});
  let checkOver = $state<'whole' | 'loop'>('whole');
  let loopChecks = $state.raw<Record<string, Measures>>({});
  let measured = $state.raw<Record<string, Measures>>({});
  let measuring = $state<number | null>(null);

  $effect(() => {
    for (const { key, url } of sources) {
      if (untrack(() => tracks[key] || errors[key])) continue;
      loadTrack(url)
        .then((t) => (tracks = { ...tracks, [key]: t }))
        .catch(() => (errors = { ...errors, [key]: 'This sound could not be loaded.' }));
    }
  });

  // The octave scale is always needed, for the chart of spectra.
  $effect(() => {
    const scales: FreqScale[] = freqScale === 'log' ? ['log'] : ['log', 'linear'];
    for (const { key } of sources) {
      const t = tracks[key];
      if (!t) continue;
      for (const scale of scales) {
        const k = `${key}|${scale}`;
        if (untrack(() => specs[k])) continue;
        spectrumOf(t, scale)
          .then((s) => (specs = { ...specs, [k]: s }))
          .catch(() => (errors = { ...errors, [key]: 'The spectrogram could not be worked out.' }));
      }
    }
  });

  // The critic's measurements of each sound, worked out once it is decoded.
  $effect(() => {
    for (const { key, call } of sources) {
      const t = tracks[key];
      if (!t || untrack(() => analyses[key])) continue;
      analysisOf(t, call)
        .then((a) => (analyses = { ...analyses, [key]: a }))
        .catch(() => (errors = { ...errors, [key]: 'This sound could not be measured.' }));
    }
  });

  // Checking the loop measures that stretch alone.
  $effect(() => {
    if (checkOver !== 'loop' || !loop) return;
    const stretch = loop;
    for (const { key, call } of sources) {
      const t = tracks[key];
      const k = `${key}|${stretch.join('-')}`;
      if (!t || untrack(() => loopChecks[k])) continue;
      void analysisOf(t, call, stretch).then((a) => (loopChecks = { ...loopChecks, [k]: a.measures }));
    }
  });

  /** Measures every real recording of the kind, one after another. */
  async function measureReferences() {
    if (!reference || measuring !== null) return;
    measuring = 0;
    for (const { file, url } of reference.files) {
      if (!measured[file]) {
        try {
          const a = await analysisOf(await loadTrack(url), false, null, false);
          measured = { ...measured, [file]: a.measures };
        } catch {
          // A recording that cannot be decoded is left out.
        }
      }
      measuring++;
    }
    measuring = null;
  }

  const many = $derived(sources.length > 1);
  const loaded = $derived(sources.filter((s) => tracks[s.key]));
  const duration = $derived(Math.max(0.01, ...loaded.map((s) => tracks[s.key].duration)));
  const gains = $derived.by(() => {
    const g = matchGains(sources.map((s) => tracks[s.key]?.loudness ?? null), sources.map((s) => tracks[s.key]?.peak ?? 0));
    return Object.fromEntries(sources.map((s, i) => [s.key, match && many ? g[i] : 0]));
  });
  const active = $derived(sources.some((s) => s.key === chosen) ? chosen : sources[0].key);
  const activeTrack = $derived(tracks[active] ?? null);
  const mine = $derived(deck.track !== null && loaded.some((s) => tracks[s.key] === deck.track));
  const position = $derived(mine ? deck.position : 0);
  const playing = $derived(mine && deck.playing);
  const loop = $derived(mine ? deck.loop : null);
  const colour = (slot: number) => colours().series[slot % 4];

  // The deck plays the sound being listened to, at its matching gain.
  $effect(() => {
    const [track, gain] = [activeTrack, gains[active] ?? 0];
    // Not following the deck here: inside a card, a question beside it may play something else.
    if (track) untrack(() => deck.use(track, gain));
  });

  // One of these sounds played from elsewhere, as by a question in the same card.
  $effect(() => {
    const track = deck.track;
    untrack(() => {
      const heard = loaded.find((s) => tracks[s.key] === track)?.key;
      if (heard && heard !== active && activeTrack) chosen = heard;
    });
  });

  // Showing the whole time line stays that way as longer sounds arrive.
  let shown = 0;
  $effect(() => {
    const d = duration;
    untrack(() => {
      span = span.start <= 0 && span.end >= shown - 1e-6 ? { start: 0, end: d } : within(span, d);
    });
    shown = d;
  });

  // Zoomed in, the view pages along with the playhead.
  $effect(() => {
    const p = position;
    if (!playing) return;
    const view = untrack(() => span);
    const length = view.end - view.start;
    if (p > view.end || p < view.start) span = within({ start: p - length * 0.05, end: p + length * 0.95 }, duration);
  });

  // A new sound starts from the beginning, without a loop left from another page.
  deck.reset();
  onDestroy(() => deck.pause());

  // Notes pinned to the sounds in the stack, numbered along it; the rest are counted.
  const allPins = $derived(pinsOf(lab.data!, sound));
  const shownPins = $derived<ShownPin[]>(allPins.filter((p) => sources.some((s) => s.key === p.source)).map((p, i) => ({ ...p, n: i + 1 })));
  const hiddenPins = $derived(allPins.filter((p) => !sources.some((s) => s.key === p.source)));
  const lanePins = (key: string) => shownPins.filter((p) => p.source === key);

  /** Shows a moment, or loops a stretch, with a little around it in view. */
  function goTo(key: string, at: number, end?: number) {
    const t = tracks[key];
    if (!t) return;
    listen(key);
    if (end !== undefined && end > at) {
      const pad = Math.max(0.25, (end - at) * 0.1);
      span = within({ start: at - pad, end: end + pad }, duration);
      deck.setLoop([at, Math.min(end, t.duration)]);
    } else {
      const length = Math.min(span.end - span.start, 6);
      span = within({ start: at - length / 2, end: at + length / 2 }, duration);
      deck.seek(Math.min(at, t.duration));
    }
  }

  const jumpToPin = (p: PlacedPin) => goTo(p.source, p.at, p.end);

  // The address's moment, once the first sound is ready.
  let started = false;
  $effect(() => {
    if (started || !moment || !tracks[sources[0].key] || !mine) return;
    started = true;
    untrack(() => goTo(sources[0].key, moment.at, moment.end));
  });

  /** Listens to another sound, at the same moment. */
  function listen(key: string) {
    if (key === active) {
      if (!mine && tracks[key]) deck.use(tracks[key], gains[key] ?? 0);
      return;
    }
    previous = active;
    chosen = key;
    const t = tracks[key];
    if (t) deck.use(t, gains[key] ?? 0);
  }

  function toggle() {
    if (!activeTrack) return;
    if (!mine) deck.use(activeTrack, gains[active] ?? 0);
    deck.toggle();
  }

  const seekIn = (key: string) => (t: number) => {
    listen(key);
    deck.seek(t);
  };
  const loopIn = (key: string) => (l: [number, number]) => {
    listen(key);
    deck.setLoop(l);
  };
  const zoomBy = (factor: number, anchor = (span.start + span.end) / 2) => (span = zoom(span, factor, anchor, duration));
  const panBy = (seconds: number) => (span = pan(span, seconds, duration));
  const fit = () => (span = { start: 0, end: duration });
  function zoomToLoop() {
    if (!loop) return;
    const pad = (loop[1] - loop[0]) * 0.05;
    span = within({ start: loop[0] - pad, end: loop[1] + pad }, duration);
  }
  /** The next spike after the playhead, a moment before it, with a few seconds in view. */
  function nextSpike(key: string) {
    const times = analyses[key]?.spikes.times ?? [];
    const at = times.find((t) => t > position + 0.3) ?? times[0];
    if (at === undefined) return;
    const length = Math.min(span.end - span.start, 3);
    span = within({ start: at - length / 2, end: at + length / 2 }, duration);
    listen(key);
    deck.seek(Math.max(0, at - 0.3));
  }

  function jumpTo(key: string, at: number) {
    if (at < span.start || at > span.end) span = within({ start: at - (span.end - span.start) / 2, end: at + (span.end - span.start) / 2 }, duration);
    listen(key);
    deck.seek(at);
  }

  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea, button, a, audio, summary')) return;
    // Scrolled away from, it leaves the keys to the page.
    const { top, bottom } = box.getBoundingClientRect();
    if (bottom < 0 || top > innerHeight) return;
    const n = Number(e.key);
    if (e.key === ' ') toggle();
    else if (n >= 1 && n <= sources.length) listen(sources[n - 1].key);
    else if (e.key === 's' && previous && sources.some((s) => s.key === previous)) listen(previous);
    else if (e.key === '+' || e.key === '=') zoomBy(0.5, position);
    else if (e.key === '-') zoomBy(2, position);
    else if (e.key === '0') fit();
    else if (e.key === 'Escape' && loop) deck.setLoop(null);
    else return;
    e.preventDefault();
  }

  const display = (key: string) => specs[`${key}|${freqScale}`] ?? null;
  const top = $derived(Math.max(...sources.map((s) => (display(s.key) ? levelTop(display(s.key)!) : -Infinity))));
  const gradient = $derived(`linear-gradient(to right, ${colours().spectrum.join(', ')})`);
  const bands = Object.entries(BANDS) as [Band, (typeof BANDS)[Band]][];

  const timeLines = (pick: (a: Analysis) => Float32Array | undefined): TimeLine[] =>
    sources.flatMap((s) => {
      const series = analyses[s.key]?.series;
      const values = series && pick(analyses[s.key]);
      return series && values ? [{ key: s.key, label: s.label, colour: colour(s.slot), values, step: series.step }] : [];
    });
  const loudnessLines = $derived(timeLines((a) => a.series?.loudness));
  const floorLines = $derived(timeLines((a) => a.series?.floor));
  const brightnessLines = $derived(timeLines((a) => a.series?.brightness));

  const refMeasures = $derived(reference ? reference.files.filter((f) => measured[f.file]).map((f) => ({ file: f.file, measures: measured[f.file] })) : []);
  const ranges = $derived(reference?.ranges ?? (refMeasures.length >= 3 ? rangesOf(refMeasures.map((r) => r.measures)) : null));
  const checkLanes = $derived(
    sources.map((s, i) => ({
      key: s.key,
      label: s.label,
      colour: colour(s.slot),
      number: i + 1,
      score: s.score,
      measures: checkOver === 'loop' && loop ? (loopChecks[`${s.key}|${loop.join('-')}`] ?? null) : (analyses[s.key]?.measures ?? null),
    })),
  );

  const stretch = $derived<[number, number]>(over === 'view' ? [span.start, span.end] : over === 'loop' && loop ? loop : [0, Infinity]);
  const spectra = $derived<SpectrumLine[]>(
    sources
      .filter((s) => specs[`${s.key}|log`])
      .map((s) => {
        const spec = specs[`${s.key}|log`];
        const freqs = rowFrequencies(spec);
        const gain = gains[s.key] ?? 0;
        return { key: s.key, label: s.label, colour: colour(s.slot), freqs, levels: smoothSpectrum(averageSpectrum(spec, ...stretch), freqs).map((v) => v + gain) };
      }),
  );
</script>

<svelte:window onkeydown={key} />

<section class={['viewer', { card: !brief }]} bind:this={box} aria-label="Waveforms and spectrograms">
  <div class="bar">
    <button class="tool primary" onclick={toggle} disabled={!activeTrack}>{playing ? 'Pause' : 'Play'}</button>
    <span class="time">{formatTime(position)} of {formatTime(activeTrack?.duration ?? 0)}</span>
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

  {#if many}
    <div class="bar">
      <fieldset class="seg">
        <legend class="small soft">Hear</legend>
        {#each sources as s, i (s.key)}
          <label>
            <input type="radio" name={`${uid}-hear`} checked={active === s.key} onchange={() => listen(s.key)} />
            <span><i class="swatch" style:background={colour(s.slot)}></i>{i + 1} {s.label}</span>
          </label>
        {/each}
      </fieldset>
      <label class="check" title="Quiet ones are turned up as far as their peaks allow, so nothing clips"><input type="checkbox" bind:checked={match} /> Match loudness</label>
    </div>
    <p class="small soft">Switching carries on at the same moment. Keys 1 to {sources.length} switch, S goes back to the one before. Matching turns quiet ones up as far as their peaks allow, and louder ones down to meet them, so nothing clips.</p>
  {/if}

  <div class="bar">
    <button class="tool" onclick={() => zoomBy(0.5)}>Zoom in</button>
    <button class="tool" onclick={() => zoomBy(2)}>Zoom out</button>
    <button class="tool" onclick={fit}>Whole sound</button>
    {#if loop}
      <span>Looping {formatTime(loop[0])} to {formatTime(loop[1])} ({formatTime(loop[1] - loop[0])})</span>
      <button class="tool" onclick={zoomToLoop}>Zoom to loop</button>
      <button class="tool" onclick={() => deck.setLoop(null)}>Stop looping</button>
    {:else}
      <span class="small soft">Drag across a sound to loop a stretch.</span>
    {/if}
  </div>

  {#if activeTrack}
    <Overview track={activeTrack} {duration} {span} {position} onspan={(s) => (span = s)} />
  {/if}

  {#each sources as s, i (s.key)}
    <Lane
      label={s.label}
      colour={colour(s.slot)}
      number={i + 1}
      track={tracks[s.key] ?? null}
      spec={display(s.key)}
      error={errors[s.key] ?? ''}
      active={active === s.key}
      {many}
      gain={gains[s.key] ?? 0}
      {span}
      {duration}
      {position}
      {loop}
      {cursor}
      {waveScale}
      {range}
      band={deck.band}
      showSpec={showSpecs}
      onseek={seekIn(s.key)}
      onloop={loopIn(s.key)}
      onzoom={zoomBy}
      onpan={panBy}
      onhover={(t) => (cursor = t)}
      spikes={analyses[s.key]?.spikes.times ?? null}
      pins={lanePins(s.key)}
      onspike={() => nextSpike(s.key)}
      onremove={many && onremove ? () => onremove(s.key) : undefined}
    />
  {/each}

  <Pins
    {sound}
    round={latestRound(lab.data!)}
    pins={shownPins}
    hidden={hiddenPins}
    lanes={sources.map((s) => ({ key: s.key, label: s.label, colour: colour(s.slot) }))}
    {active}
    {position}
    {loop}
    onjump={jumpToPin}
  />

  {#if brief}
    <p><button aria-expanded={more} onclick={() => (more = !more)}>{more ? 'Fewer measurements' : 'More: loudness over time, spectrum, checks and levels'}</button></p>
  {/if}

  {#if more}
  <div class="over-time">
    <h3 class="part">Over time</h3>
    {#if many}
      <ul class="key small">
        {#each sources as s (s.key)}<li><i class="swatch" style:background={colour(s.slot)}></i>{s.label}</li>{/each}
        <li class="soft">As recorded, not matched.</li>
      </ul>
    {/if}
    {#if loudnessLines.length}
      {@render chart('Loudness, 400 ms at a time', loudnessLines, (v, d) => `${formatDb(v, d).replace(' dB', '')} LUFS`, false, -70)}
      {@render chart('Floor: the quietest 10 % of each second, the bed under the events', floorLines, (v, d) => formatDb(v, d), false, -119)}
      {@render chart('Brightness: the centre of the spectrum, 100 Hz to 12 kHz, over half a second', brightnessLines, formatHz, true, -Infinity, 5)}
      <TimeAxis {span} />
    {:else}
      <p class="soft">Measuring…</p>
    {/if}
  </div>
  {/if}

  <div class="bar">
    <fieldset class="seg">
      <legend class="small soft">Waveform</legend>
      <label><input type="radio" name={`${uid}-wave`} bind:group={waveScale} value="linear" /><span>Amplitude</span></label>
      <label><input type="radio" name={`${uid}-wave`} bind:group={waveScale} value="db" /><span>Decibels</span></label>
    </fieldset>
    <label class="check"><input type="checkbox" bind:checked={showSpecs} /> Spectrograms</label>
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
    {#if Number.isFinite(top)}
      <div class="legend small" aria-label={`Spectrogram colours from ${formatDb(top - range, 0)} to ${formatDb(top, 0)}`}>
        <span>{formatDb(top - range, 0)}</span>
        <span class="ramp" style:background={gradient}></span>
        <span>{formatDb(top, 0)}</span>
      </div>
    {/if}
  </div>
  {#if many}<p class="small soft">Each spectrogram has its own colour scale, from its loudest moment down.</p>{/if}

  {#if more}
  <h3 class="part">Average spectrum</h3>
  <div class="bar">
    <label class="pick">
      <span class="small soft">Over</span>
      <select bind:value={over}>
        <option value="whole">the whole sound</option>
        <option value="view">the stretch in view</option>
        <option value="loop" disabled={!loop}>the loop</option>
      </select>
    </label>
    {#if many}<span class="small soft">{match ? 'Levels as heard, matched in loudness.' : 'Levels as recorded.'}</span>{/if}
  </div>
  {#if spectra.length}
    <SpectrumChart lines={spectra} />
  {:else}
    <p class="soft">Working out the spectra…</p>
  {/if}

  <h3 class="part">Checks against real recordings</h3>
  <div class="bar">
    <label class="pick">
      <span class="small soft">Check</span>
      <select bind:value={checkOver}>
        <option value="whole">the whole sound</option>
        <option value="loop" disabled={!loop}>the loop</option>
      </select>
    </label>
    {#if checkOver === 'loop' && loop}<span class="small soft">{formatTime(loop[0])} to {formatTime(loop[1])}; checks need a few seconds to mean much.</span>{/if}
  </div>
  <Checks
    lanes={checkLanes}
    kind={reference?.kind}
    {ranges}
    from={reference?.ranges ? 'critic' : ranges ? 'here' : null}
    references={refMeasures}
    total={reference?.files.length ?? 0}
    {measuring}
    onmeasure={measureReferences}
  />

  <h3 class="part">Levels</h3>
  <div class="scroll">
    <table class="small">
      <thead>
        <tr>
          <th scope="col">Sound</th>
          <th scope="col">Length</th>
          <th scope="col">Loudness</th>
          <th scope="col">Average (RMS)</th>
          <th scope="col">Peak</th>
          {#if many}<th scope="col">To match</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each loaded as s (s.key)}
          {@render row(s, tracks[s.key])}
        {/each}
      </tbody>
    </table>
  </div>
  {/if}

  <p class="small soft">
    Click to jump, drag to loop a stretch, Ctrl + scroll or pinch to zoom, Shift + scroll to move along. Keys: Space plays and pauses, + and − zoom, 0 shows the whole sound, Esc stops looping, the arrows move the playhead. Loudness is in LUFS, as broadcasters measure it.
  </p>
</section>

{#snippet chart(title: string, lines: TimeLine[], format: (v: number, decimals?: number) => string, log: boolean, floor = -Infinity, smooth = 1)}
  <TimeChart
    {title}
    {lines}
    {format}
    {log}
    {floor}
    {smooth}
    {span}
    {duration}
    {position}
    {loop}
    {cursor}
    onseek={(t) => deck.seek(t)}
    onloop={(l) => deck.setLoop(l)}
    onzoom={zoomBy}
    onpan={panBy}
    onhover={(t) => (cursor = t)}
  />
{/snippet}

{#snippet row(s: LaneSource, t: Track)}
  <tr>
    <th scope="row">{#if many}<i class="swatch" style:background={colour(s.slot)}></i>{/if}{s.label}</th>
    <td>{formatTime(t.duration, 1)}</td>
    <td>{t.loudness === null ? 'silent' : `${formatDb(t.loudness).replace(' dB', '')} LUFS`}</td>
    <td>{formatDb(db(t.summary.rms))}</td>
    <td>{formatDb(db(t.summary.peak))} at <button onclick={() => jumpTo(s.key, t.summary.peakAt)}>{formatTime(t.summary.peakAt)}</button></td>
    {#if many}<td>{formatDb(gains[s.key] ?? 0)}</td>{/if}
  </tr>
{/snippet}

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

  .part {
    font-size: 1rem;
    margin-top: 0.8rem;
  }

  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  /* Lined up with the lanes' plots. */
  .over-time {
    display: grid;
    gap: 0.3rem;
    padding-left: calc(0.6rem + 3px);
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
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

  .seg input:focus-visible + span {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tool.primary {
    min-width: 5.5rem;
    font-weight: 600;
  }

  .pick,
  .check {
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

  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
    margin-right: 0.35rem;
    vertical-align: -0.1rem;
  }

  .scroll {
    overflow-x: auto;
  }

  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.2rem 0.6rem;
    text-align: right;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }

  th[scope='row'],
  th:first-child {
    text-align: left;
  }

  td button {
    padding: 0;
  }
</style>
