<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { answerOf, arrange, OTHER_CHOICES } from '../lib/collab';
  import { deck } from '../lib/deck.svelte';
  import { formatTime, matchGains } from '../lib/dsp';
  import { changeAnswer, lab } from '../lib/lab.svelte';
  import { parseSource, sourceLabel, sourceUrl, type Question } from '../lib/model';
  import { viewsInPlace } from '../lib/place.svelte';
  import { href } from '../lib/route';
  import { loadTrack, type Track } from '../lib/tracks';
  import InPlace from './viewer/InPlace.svelte';

  /**
   * One of the agent's questions: listen to each option at the same moment, matched in
   * loudness, and choose. A blind question hides which is which until it is answered.
   */
  let { q }: { q: Question } = $props();

  const uid = $props.id();
  const data = $derived(lab.data!);
  const options = $derived(
    arrange(q).map((o) => {
      const source = parseSource(o.source)!;
      return { ...o, url: sourceUrl(source, q.sound), name: sourceLabel(source) };
    }),
  );
  const answer = $derived(answerOf(data, q));
  const revealed = $derived(!q.blind || Boolean(answer?.choice));

  let tracks = $state.raw<Record<string, Track>>({});
  let failed = $state(false);
  let hearing = $state('');

  $effect(() => {
    for (const o of options) {
      if (untrack(() => tracks[o.key])) continue;
      loadTrack(o.url)
        .then((t) => (tracks = { ...tracks, [o.key]: t }))
        .catch(() => (failed = true));
    }
  });

  const ready = $derived(options.every((o) => tracks[o.key]));
  const gains = $derived.by(() => {
    const g = matchGains(options.map((o) => tracks[o.key]?.loudness ?? null), options.map((o) => tracks[o.key]?.peak ?? 0));
    return Object.fromEntries(options.map((o, i) => [o.key, g[i]]));
  });
  const mine = $derived(deck.track !== null && options.some((o) => tracks[o.key] === deck.track));
  const current = $derived(mine ? (options.find((o) => tracks[o.key] === deck.track)?.key ?? '') : '');

  function hear(key: string) {
    const t = tracks[key];
    if (!t) return;
    hearing = key;
    // Taken from another page fresh: from the start, every band, full speed, no loop of theirs.
    if (!mine) deck.reset(true);
    deck.use(t, gains[key] ?? 0);
    if (q.stretch && !deck.loop) deck.setLoop([q.stretch[0], Math.min(q.stretch[1], t.duration)]);
  }

  function toggle() {
    if (!mine) hear(hearing || options[0].key);
    deck.toggle();
  }

  onDestroy(() => mine && deck.pause());

  function choose(choice: string) {
    changeAnswer(q.round, q.id, { ...answer, choice });
  }

  const nameOf = (key: string) => options.find((o) => o.key === key);
  const choiceText = (key: string) => {
    const o = nameOf(key);
    if (o) return revealed ? `${o.letter}: ${o.name}` : o.letter;
    return OTHER_CHOICES.find((c) => c.key === key)?.label ?? key;
  };
  const viewer = $derived(
    href({
      page: 'view',
      id: q.sound,
      sources: options.map((o) => parseSource(o.source)!),
      ...(q.stretch && { moment: { at: q.stretch[0], end: q.stretch[1] } }),
    }),
  );
</script>

<section class="card question" {@attach viewsInPlace(`question/${q.id}`)}>
  <p class="small soft">
    <a href={href({ page: 'sound', id: q.sound })}>{data.sounds[q.sound].group}: {data.sounds[q.sound].name}</a> · round {q.round}{q.blind ? ' · blind' : ''}
    {#if q.stretch}· {formatTime(q.stretch[0])} to {formatTime(q.stretch[1])}{/if}
  </p>
  <h3>{q.ask}</h3>
  {#if q.why}<p class="small soft">{q.why}</p>{/if}

  {#if failed}
    <p class="warn">These could not all be loaded.</p>
  {:else}
    <div class="bar">
      <button class="tool primary" onclick={toggle} disabled={!ready}>{mine && deck.playing ? 'Pause' : 'Play'}</button>
      <button class="tool" onclick={() => deck.stop()} disabled={!mine || (!deck.playing && deck.position <= (deck.loop?.[0] ?? 0))} title="Stop and go back to the start">Stop</button>
      <fieldset class="seg">
        <legend class="small soft">Hear</legend>
        {#each options as o (o.key)}
          <label>
            <input type="radio" name={`${uid}-hear`} checked={current === o.key} onchange={() => hear(o.key)} disabled={!ready} />
            <span>{revealed ? `${o.letter}: ${o.name}` : o.letter}</span>
          </label>
        {/each}
      </fieldset>
      <span class="time small">{ready ? (mine ? formatTime(deck.position) : '') : 'Loading…'}</span>
    </div>
    <p class="small soft">Switching carries on at the same moment, matched in loudness{q.stretch ? ', round the stretch asked about' : ''}.</p>
  {/if}

  <fieldset class="answer">
    <legend class="small">Your answer</legend>
    {#each [...options.map((o) => o.key), ...OTHER_CHOICES.map((c) => c.key)] as key (key)}
      <label><input type="radio" name={`${uid}-answer`} checked={answer?.choice === key} onchange={() => choose(key)} /> {choiceText(key)}</label>
    {/each}
  </fieldset>
  <label>
    <span class="small soft">Anything to add</span>
    <textarea value={answer?.note ?? ''} oninput={(e) => changeAnswer(q.round, q.id, { ...answer, note: e.currentTarget.value })}></textarea>
  </label>
  {#if q.blind && answer?.choice}
    <p class="small">Which was which: {options.map((o) => `${o.letter} was ${o.name}`).join(', ')}.</p>
  {/if}
  {#if revealed}<p class="small"><a href={viewer}>Waveforms and spectrograms</a></p>{/if}
  <InPlace owner={`question/${q.id}`} />
</section>

<style>
  .question {
    display: grid;
    /* Not wider than the card, however long the viewer's lines are. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.4rem;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.8rem;
  }

  legend {
    float: left;
    margin-right: 0.5rem;
  }

  .seg {
    gap: 0.25rem;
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
    min-width: 2.5rem;
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--card);
    text-align: center;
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

  .tool:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .time {
    font-variant-numeric: tabular-nums;
  }

  .answer label {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 2rem;
  }
</style>
