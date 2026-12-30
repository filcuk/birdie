<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { hasAudio, lastSaid, roundOf, versionAt } from '../lib/model';
  import { href } from '../lib/route';
  import FeedbackForm from './FeedbackForm.svelte';
  import Player from './Player.svelte';
  import Said from './Said.svelte';
  import Scores from './Scores.svelte';

  /** One sound as heard in round n: what changed, before and after, and the listener's form. */
  let { n, id }: { n: number; id: string } = $props();

  const data = $derived(lab.data!);
  const before = $derived(n > 0 ? versionAt(data, n - 1, id) : undefined);
  const now = $derived(versionAt(data, n, id)!);
  const changed = $derived(n > 0 && now === n);
  const earlier = $derived(lastSaid(data, n, id));
  const comparable = $derived(changed && before !== undefined && hasAudio(data, before, id) && hasAudio(data, n, id));
</script>

<section class="card">
  <div class="head">
    <h3>{data.sounds[id].group}: {data.sounds[id].name}</h3>
    <a href={`#sound/${id}`} class="small">Full history</a>
  </div>
  {#if changed && before === undefined}<p class="small soft">New this round</p>{/if}
  {#if changed}<p>{roundOf(data, n)?.changes[id]}</p>{/if}
  {#if earlier !== undefined}<Said n={earlier} {id} />{/if}
  <div class="players">
    {#if changed && before !== undefined}<Player n={before} {id} label={`Before (round ${before})`} />{/if}
    <Player n={now} {id} label={changed ? `Now (round ${n})` : `Unchanged since round ${now}`} />
  </div>
  {#if comparable}
    <p class="small"><a href={href({ page: 'view', id, sources: [{ round: n }, { round: before! }] })}>Compare before and now</a>, switching at the same moment</p>
  {/if}
  <FeedbackForm {n} {id} />
  {#if changed || n === 0}<Scores {n} {id} own={changed} />{/if}
</section>

<style>
  .players {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 0.5rem 1rem;
    margin: 0.75rem 0;
  }
</style>
