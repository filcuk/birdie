<script lang="ts">
  import FeedbackForm from '../components/FeedbackForm.svelte';
  import Viewer from '../components/viewer/Viewer.svelte';
  import { lab } from '../lib/lab.svelte';
  import { hasAudio, roundOf, versionAt } from '../lib/model';
  import { href } from '../lib/route';

  /** One version of a sound in the viewer, with the other versions a click away. */
  let { n, id }: { n: number; id: string } = $props();

  const data = $derived(lab.data!);
  const sound = $derived(data.sounds[id]);
  const versions = $derived(data.rounds.filter((r) => versionAt(data, r.n, id) === r.n && hasAudio(data, r.n, id)).map((r) => r.n));
  const round = $derived(roundOf(data, n)!);
</script>

<h2>{sound.group}: {sound.name}</h2>
<p class="small">
  <a href={href({ page: 'sound', id })}>Full history</a> · <a href={href({ page: 'round', n })}>{n === 0 ? round.title : `Round ${n}`}</a>
</p>

{#if versions.length > 1}
  <nav class="versions" aria-label="Versions of this sound">
    <span class="small soft">Version from</span>
    {#each versions as v (v)}
      <a href={href({ page: 'view', n: v, id })} aria-current={v === n ? 'page' : undefined}>{v === 0 ? 'Start' : `Round ${v}`}</a>
    {/each}
  </nav>
  <p class="small soft">Switching version while playing carries on at the same moment, with the same loop and zoom.</p>
{/if}

{#if round.changes[id]}<p>{round.changes[id]}</p>{/if}

{#if hasAudio(data, n, id)}
  <Viewer src={`/api/audio/${n}/${id}.ogg`} name={sound.name} />
{:else}
  <p class="card">No audio of this version on this computer. Rebuild it with <code>npm run lab:round -- {n}</code>.</p>
{/if}

<section class="card">
  <h3>Your feedback on {n === 0 ? 'the first round' : `round ${n}`}</h3>
  <FeedbackForm {n} {id} />
</section>

<style>
  .versions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin: 0.5rem 0;
  }

  .versions a {
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
    background: var(--card);
  }

  .versions a[aria-current] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
</style>
