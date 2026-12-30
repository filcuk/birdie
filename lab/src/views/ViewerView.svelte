<script lang="ts">
  import FeedbackForm from '../components/FeedbackForm.svelte';
  import Viewer, { type LaneSource, type ReferenceSet } from '../components/viewer/Viewer.svelte';
  import { CALLS, type CheckName } from '../lib/critic';
  import { lab } from '../lib/lab.svelte';
  import { assignSlots, MAX_SOURCES, roundOf, sourceKey, sourceLabel, sourceUrl, usableSources, versionsOf, type Source } from '../lib/model';
  import { href, type Moment } from '../lib/route';

  /** Versions of a sound and real recordings, side by side in the viewer. */
  let { id, sources, moment }: { id: string; sources: Source[]; moment?: Moment } = $props();

  const data = $derived(lab.data!);
  const sound = $derived(data.sounds[id]);
  const versions = $derived(versionsOf(data, id));
  const shown = $derived(usableSources(data, id, sources));
  const keys = $derived(shown.map(sourceKey));
  const full = $derived(shown.length >= MAX_SOURCES);

  // Colours follow each sound while it stays on the page.
  let slots = new Map<string, number>();
  const lanes = $derived.by<LaneSource[]>(() => {
    slots = assignSlots(slots, keys);
    return shown.map((s) => ({
      key: sourceKey(s),
      url: sourceUrl(s, id),
      label: sourceLabel(s),
      slot: slots.get(sourceKey(s))!,
      // Real recordings are measured as they are, as the critic measures them for its ranges.
      call: 'round' in s && CALLS.has(id),
      score: 'round' in s ? data.scores[s.round]?.[id] : undefined,
    }));
  });

  const reference = $derived.by<ReferenceSet | null>(() => {
    const kind = sound.reference;
    if (!kind) return null;
    const files = (data.references[kind] ?? []).map((file) => ({ file, url: sourceUrl({ kind, file }, id) }));
    const ranges = (data.ranges[kind] as Partial<Record<CheckName, [number, number]>> | undefined) ?? null;
    return { kind, ranges, files };
  });

  const go = (next: Source[]) => (location.hash = href({ page: 'view', id, sources: next }));
  const remove = (key: string) => go(shown.filter((s) => sourceKey(s) !== key));
  const toggleRound = (n: number) => (keys.includes(String(n)) ? shown.length > 1 && remove(String(n)) : !full && go([...shown, { round: n }]));

  // The listener's own kind of recording first, then the rest.
  const kinds = $derived(Object.keys(data.references).sort((a, b) => Number(b === sound.reference) - Number(a === sound.reference) || a.localeCompare(b)));

  function addReference(e: Event & { currentTarget: HTMLSelectElement }) {
    const [kind, file] = e.currentTarget.value.split('~');
    e.currentTarget.value = '';
    if (kind && file && !full) go([...shown, { kind, file }]);
  }

  const latest = $derived(Math.max(-1, ...shown.flatMap((s) => ('round' in s ? [s.round] : []))));
  const changes = $derived(shown.flatMap((s) => ('round' in s && roundOf(data, s.round)?.changes[id] ? [{ n: s.round, text: roundOf(data, s.round)!.changes[id] }] : [])));
</script>

<h2>{sound.group}: {sound.name}</h2>
<p class="small"><a href={href({ page: 'sound', id })}>Full history</a></p>

<div class="pickers">
  <div class="row" role="group" aria-label="Versions shown">
    <span class="small soft">Versions</span>
    {#each versions as v (v)}
      <button
        class="chip"
        aria-pressed={keys.includes(String(v))}
        disabled={!keys.includes(String(v)) && full}
        onclick={() => toggleRound(v)}>{v === 0 ? 'Start' : `Round ${v}`}</button
      >
    {/each}
  </div>
  {#if kinds.length}
    <label class="row">
      <span class="small soft">Add a real recording</span>
      <select onchange={addReference} disabled={full}>
        <option value="">{full ? `Up to ${MAX_SOURCES} at once` : 'Choose…'}</option>
        {#each kinds as kind (kind)}
          <optgroup label={kind === sound.reference ? `${kind}, measured against` : kind}>
            {#each data.references[kind] as file (file)}
              <option value={`${kind}~${file}`} disabled={keys.includes(`${kind}~${file}`)}>{file}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
    </label>
  {/if}
  <p class="small soft">Up to {MAX_SOURCES} at once. Real recordings stay on this computer.</p>
</div>

{#each changes as c (c.n)}
  <p><span class="soft">{c.n === 0 ? 'Start' : `Round ${c.n}`}:</span> {c.text}</p>
{/each}

{#if lanes.length}
  <Viewer sources={lanes} {reference} onremove={remove} sound={id} {moment} />
{:else}
  <p class="card">None of these can be played on this computer. Rebuild a round's audio with <code>npm run lab:round -- &lt;round&gt;</code>.</p>
{/if}

{#if latest >= 0}
  <section class="card">
    <h3>Your feedback on {latest === 0 ? 'the first round' : `round ${latest}`}</h3>
    <FeedbackForm n={latest} {id} />
  </section>
{/if}

<style>
  .pickers {
    display: grid;
    gap: 0.4rem;
    margin: 0.5rem 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .chip {
    padding: 0.2rem 0.6rem;
    min-height: 2rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--card);
    text-decoration: none;
  }

  .chip[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  .chip:disabled {
    cursor: default;
    opacity: 0.6;
  }

  select {
    font: inherit;
    color: inherit;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    min-height: 2rem;
    max-width: 100%;
  }
</style>
