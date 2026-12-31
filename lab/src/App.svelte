<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { deck } from './lib/deck.svelte';
  import { sessionPlayer } from './lib/session.svelte';
  import { lab, load, saver } from './lib/lab.svelte';
  import { href, parseRoute, type Route } from './lib/route';
  import NotesView from './views/NotesView.svelte';
  import QuestionsView from './views/QuestionsView.svelte';
  import SessionsView from './views/SessionsView.svelte';
  import ClipsView from './views/ClipsView.svelte';
  import { openQuestions } from './lib/collab';
  import { toReview } from './lib/model';
  import { needsYou, standing } from './lib/verdicts';
  import RoundView from './views/RoundView.svelte';
  import SoundsView from './views/SoundsView.svelte';
  import SoundView from './views/SoundView.svelte';
  import ViewerView from './views/ViewerView.svelte';

  let hash = $state(location.hash);

  const route = $derived<Route | null>(
    lab.data
      ? parseRoute(
          hash,
          lab.data.rounds.map((r) => r.n),
          Object.keys(lab.data.sounds),
        )
      : null,
  );

  const asked = $derived(lab.data ? openQuestions(lab.data).length : 0);
  const proposed = $derived(Object.values(lab.data?.candidates ?? {}).filter((c) => needsYou(standing(c, lab.data?.verdicts?.[c.voice]))).length);

  const unrated = $derived(new Map(lab.data?.rounds.map((r) => [r.n, toReview(lab.data!, r.n).length])));

  /** How far down each page was when it was left, to come back to the same sound. */
  const left = new Map<string, number>();

  onMount(() => {
    void load();
    history.scrollRestoration = 'manual';
    const show = () => {
      void saver.flush();
      // Another version of the sound in the viewer stays where it is on the page.
      const same = hash.startsWith('#view/') && location.hash.startsWith('#view/') && hash.split('/')[1] === location.hash.split('/')[1];
      left.set(hash, scrollY);
      // Back from a sound's own pages, a review is where it was; anything else starts at the top.
      const back = /^#(view|sound)\//.test(hash) && !/^#(view|sound)\//.test(location.hash);
      hash = location.hash;
      if (!same) void tick().then(() => scrollTo(0, (back && left.get(hash)) || 0));
    };
    const leave = () => void saver.flush();
    // One sound at a time, here or in the viewer.
    const solo = (e: Event) => {
      for (const a of document.querySelectorAll('audio')) if (a !== e.target) a.pause();
      deck.pause();
      sessionPlayer.stop();
    };
    addEventListener('hashchange', show);
    addEventListener('pagehide', leave);
    document.addEventListener('play', solo, true);
    return () => {
      removeEventListener('hashchange', show);
      removeEventListener('pagehide', leave);
      document.removeEventListener('play', solo, true);
    };
  });
</script>

<h1>Birdie sound lab</h1>

{#if lab.error}
  <p>{lab.error}</p>
{:else if lab.data && route}
  <nav aria-label="Rounds">
    {#each lab.data.rounds as r (r.n)}
      <a href={href({ page: 'round', n: r.n })} aria-current={route.page === 'round' && route.n === r.n ? 'page' : undefined}>
        {r.n === 0 ? 'Start' : `Round ${r.n}`}{@render count(unrated.get(r.n) ?? 0, 'to rate')}
      </a>
    {/each}
    <a href="#sounds" aria-current={route.page === 'sounds' || route.page === 'sound' ? 'page' : undefined}>All sounds</a>
    <a href="#questions" aria-current={route.page === 'questions' ? 'page' : undefined}>Questions{@render count(asked, 'to answer')}</a>
    <a href="#sessions" aria-current={route.page === 'sessions' ? 'page' : undefined}>Sessions</a>
    <a href="#clips" aria-current={route.page === 'clips' ? 'page' : undefined}>Clips{@render count(proposed, 'to decide')}</a>
    <a href="#notes" aria-current={route.page === 'notes' ? 'page' : undefined}>Lessons</a>
  </nav>
  <main>
    {#if route.page === 'round'}
      {#key route.n}<RoundView n={route.n} />{/key}
    {:else if route.page === 'sounds'}
      <SoundsView />
    {:else if route.page === 'sound'}
      {#key route.id}<SoundView id={route.id} />{/key}
    {:else if route.page === 'view'}
      {#key route.id}<ViewerView id={route.id} sources={route.sources} moment={route.moment} />{/key}
    {:else if route.page === 'sessions'}
      <SessionsView />
    {:else if route.page === 'clips'}
      <ClipsView />
    {:else if route.page === 'questions'}
      <QuestionsView />
    {:else}
      <NotesView />
    {/if}
  </main>
{:else}
  <p class="soft">Loading…</p>
{/if}

{#snippet count(n: number, what: string)}
  {#if n}{' '}<span class="count" title={`${n} ${what}`}>{n}<span class="hidden"> {what}</span></span>{/if}
{/snippet}

<div class="status" role="status">{lab.status}</div>

<style>
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  nav a {
    padding: 0.35rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    color: inherit;
    text-decoration: none;
    background: var(--card);
  }

  nav a[aria-current] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  .count {
    display: inline-block;
    min-width: 1.4em;
    padding: 0 0.35em;
    border-radius: 999px;
    background: var(--warn);
    color: var(--card);
    font-size: 0.8rem;
    font-weight: 600;
    text-align: center;
  }

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .status {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    padding: 0.4rem 0.8rem;
    border-radius: 6px;
    background: var(--card);
    border: 1px solid var(--line);
  }

  .status:empty {
    display: none;
  }
</style>
