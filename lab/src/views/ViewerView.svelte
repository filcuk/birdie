<script lang="ts">
  import FeedbackForm from '../components/FeedbackForm.svelte';
  import Stack from '../components/viewer/Stack.svelte';
  import { lab } from '../lib/lab.svelte';
  import { roundOf, usableSources, type Source } from '../lib/model';
  import { href, type Moment } from '../lib/route';

  /** Versions of a sound and real recordings, side by side in the viewer. */
  let { id, sources, moment }: { id: string; sources: Source[]; moment?: Moment } = $props();

  const data = $derived(lab.data!);
  const sound = $derived(data.sounds[id]);
  const shown = $derived(usableSources(data, id, sources));
  const latest = $derived(Math.max(-1, ...shown.flatMap((s) => ('round' in s ? [s.round] : []))));
  const changes = $derived(shown.flatMap((s) => ('round' in s && roundOf(data, s.round)?.changes[id] ? [{ n: s.round, text: roundOf(data, s.round)!.changes[id] }] : [])));
</script>

<h2>{sound.group}: {sound.name}</h2>
<p class="small"><a href={href({ page: 'sound', id })}>Full history</a></p>

{#each changes as c (c.n)}
  <p><span class="soft">{c.n === 0 ? 'Start' : `Round ${c.n}`}:</span> {c.text}</p>
{/each}

<Stack {id} {sources} {moment} onchange={(next) => (location.hash = href({ page: 'view', id, sources: next }))} />

{#if latest >= 0}
  <section class="card">
    <h3>Your feedback on {latest === 0 ? 'the first round' : `round ${latest}`}</h3>
    <FeedbackForm n={latest} {id} />
  </section>
{/if}
