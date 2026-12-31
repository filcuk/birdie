<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { hasAudio, lastSaid, ratedIn, roundOf, toReview, versionAt } from '../lib/model';
  import { viewsInPlace } from '../lib/place.svelte';
  import { href } from '../lib/route';
  import FeedbackForm from './FeedbackForm.svelte';
  import Player from './Player.svelte';
  import RealPlayer from './RealPlayer.svelte';
  import Said from './Said.svelte';
  import Scores from './Scores.svelte';
  import InPlace from './viewer/InPlace.svelte';

  /**
   * One sound as heard in round n: what changed, before and after, and the listener's form. In a
   * fresh review only the sound and a real recording, until it is rated: the rest would sway the ear.
   */
  let { n, id }: { n: number; id: string } = $props();

  const owner = $derived(`${n}/${id}`);
  const data = $derived(lab.data!);
  const before = $derived(n > 0 ? versionAt(data, n - 1, id) : undefined);
  const now = $derived(versionAt(data, n, id)!);
  const changed = $derived(n > 0 && now === n);
  const earlier = $derived(lastSaid(data, n, id));
  const due = $derived(toReview(data, n).includes(id));
  const review = $derived(Boolean(roundOf(data, n)?.review));
  const comparable = $derived(changed && before !== undefined && hasAudio(data, before, id) && hasAudio(data, n, id));
</script>

<section class={['card', { due }]} {@attach viewsInPlace(owner)}>
  <div class="head">
    <h3>{data.sounds[id].group}: {data.sounds[id].name}{#if due}{' '}<span class="small warn">Not rated yet</span>{/if}</h3>
    <a href={`#sound/${id}`} class="small">Full history</a>
  </div>
  {#if review}
    <div class="players">
      <Player n={now} {id} label="The sound as it is now" />
      <RealPlayer {id} version={now} />
    </div>
    <InPlace {owner} />
    <FeedbackForm {n} {id} />
    {#if ratedIn(data, n, id)}
      <div class="past">
        <p class="small soft">{changed ? 'Changed for this round:' : `Unchanged since round ${now}`}</p>
        {@render story()}
        {#if changed && before !== undefined}<Player n={before} {id} label={`Before (round ${before})`} />{/if}
        {@render compare()}
        <Scores n={now} {id} own={now > 0} />
      </div>
    {:else}
      <p class="small soft">Rate it to see what you said before, what changed and the scores.</p>
    {/if}
  {:else}
    {@render usual()}
  {/if}
</section>

{#snippet story()}
  {#if changed}<p>{roundOf(data, n)?.changes[id]}</p>{/if}
  {#if earlier !== undefined}<Said n={earlier} {id} />{/if}
{/snippet}

{#snippet compare()}
  {#if comparable}
    <p class="small"><a href={href({ page: 'view', id, sources: [{ round: n }, { round: before! }] })}>Compare before and now</a>, switching at the same moment</p>
  {/if}
{/snippet}

{#snippet usual()}
  {#if changed && before === undefined}<p class="small soft">New this round</p>{/if}
  {@render story()}
  <div class="players">
    {#if changed && before !== undefined}<Player n={before} {id} label={`Before (round ${before})`} />{/if}
    <Player n={now} {id} label={changed ? `Now (round ${n})` : `Unchanged since round ${now}`} />
  </div>
  {@render compare()}
  <InPlace {owner} />
  <FeedbackForm {n} {id} />
  {#if changed || n === 0}<Scores {n} {id} own={changed} />{/if}
{/snippet}

<style>
  .due {
    border-left: 4px solid var(--warn);
  }

  .players {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 0.5rem 1rem;
    margin: 0.75rem 0;
  }

  .past {
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }
</style>
