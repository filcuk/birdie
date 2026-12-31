<script lang="ts">
  // Catalogue of groups to add, by category. It stays open, so several groups, or
  // the same one several times, can be added in one go.
  import Check from '@lucide/svelte/icons/check';
  import { tick } from 'svelte';
  import { CATEGORIES, GROUPS, type Group } from '../data/catalogue';
  import { makingsOf, type Making } from '../data/sounds';
  import { canAdd } from '../state/mix';
  import { player } from '../state/player.svelte';
  import LampKey from './LampKey.svelte';
  import MakingIcon, { MAKING_TEXT } from './MakingIcon.svelte';
  import Modal from './Modal.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();

  const count = (id: string) => player.groups.filter((g) => g.group === id).length;
  /** Groups with nothing playable yet are listed, but cannot be added. */
  const playable = (g: Group) => canAdd(g.id, (v) => player.canPlay(v));
  /** How the group's playable voices are made, one icon each. */
  const makings = (g: Group) => makingsOf(g.voices.filter((v) => player.canPlay(v.id)).map((v) => v.id));
  /** Short enough for one line on a phone; each icon's tooltip says it in full. */
  const KEY: [Making, string][] = [
    ['recorded', 'Recorded'],
    ['arranged', 'Arranged from recordings'],
    ['synthesised', 'Synthesised'],
  ];

  /** Where the category's groups come from (birds), when there is more than one place. */
  function byOrigin(groups: Group[]): [string, Group[]][] {
    const origins = [...new Set(groups.map((g) => g.origin ?? ''))];
    return origins.length > 1 ? origins.map((o) => [o, groups.filter((g) => (g.origin ?? '') === o)]) : [['', groups]];
  }

  /** The tile just pressed, lit for a moment so each press is seen to count. */
  let added: string | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(timer));

  async function add(id: string) {
    player.add(id);
    added = null;
    await tick();
    added = id;
    clearTimeout(timer);
    timer = setTimeout(() => (added = null), 600);
  }
</script>

<Modal bind:open title="Add a sound">
  {#snippet keys()}
    <LampKey small label light="var(--accent-light)" onclick={() => (open = false)}><Check />Done</LampKey>
  {/snippet}
  {#snippet note()}
    <p class="key">
      {#each KEY as [m, text] (m)}<span title={MAKING_TEXT[m]}><MakingIcon kind={m} hidden />{text}</span>{/each}
    </p>
  {/snippet}
  <div class="categories">
    {#each CATEGORIES as c (c.id)}
      {const groups = GROUPS.filter((g) => g.category === c.id)}
      <section style:--cat="var(--cat-{c.id})" style:--two={Math.min(2, groups.length)} style:--three={Math.min(3, groups.length)}>
        <h3>{c.name}</h3>
        <div class="groups">
          {#each byOrigin(groups) as [origin, list] (origin)}
            {#if origin}<h4>{origin}</h4>{/if}
            {#each list as g (g.id)}
              <button
                class={['group', { used: count(g.id), added: added === g.id }]}
                disabled={!playable(g)}
                onclick={() => add(g.id)}
                title={playable(g) ? g.name : `${g.name}: no sounds yet`}
              >
                <!-- Lit while the group is in the mix. -->
                <span class="lens" aria-hidden="true"></span>
                <span class="print">
                  <span class="title">
                    <span class="name">{g.name}</span>
                    {#each makings(g) as m (m)}<MakingIcon kind={m} />{/each}
                  </span>
                  <small>{g.voices.map((v) => v.name).join(', ')}</small>
                  {#if count(g.id)}
                    <em>In mix{count(g.id) > 1 ? ` ×${count(g.id)}` : ''}</em>
                  {:else if !playable(g)}
                    <em class="later">Not yet</em>
                  {/if}
                </span>
              </button>
            {/each}
          {/each}
        </div>
      </section>
    {/each}
  </div>
</Modal>

<style>
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem 0.7rem;
    margin: 0;
    font-size: 0.72rem;
    line-height: 1.4;
    color: var(--text-secondary);
    --making-size: 0.8rem;
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  /* A place, such as Europe, above its birds; across the whole row. */
  h4 {
    grid-column: 1 / -1;
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--text-secondary);
  }
  h3 {
    margin: 0 0 0.4rem;
    font-size: 0.95rem;
  }
  /* Tiles two across on a phone, three on wider screens. A category is as wide as its
     tiles need, so small ones share a row. */
  .categories {
    --columns: 2;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: 0.9rem 0.5rem;
  }
  section {
    --span: var(--two);
    grid-column: span var(--span);
    min-width: 0;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(var(--span), minmax(0, 1fr));
    gap: 0.5rem;
  }
  @media (min-width: 30rem) {
    .categories {
      --columns: 3;
    }
    section {
      --span: var(--three);
    }
  }
  /* A key with a coloured lens at one end, like those under the chart (Visualiser). Every one
     is the same size: one line of name and two of voices. */
  .group {
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    box-sizing: border-box;
    display: flex;
    align-items: stretch;
    min-width: 0;
    height: 4.45rem;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: 0.5rem;
    background-color: var(--surface-3);
    color: var(--text-primary);
    text-align: left;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 2px 0 var(--edge),
      0 3px 5px rgb(0 0 0 / 0.2);
  }
  @media (prefers-color-scheme: dark) {
    .group {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.12;
    }
  }
  /* Pushed in: it sinks by its side, and does not shrink. */
  .group:enabled:active {
    translate: 0 2px;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  .group:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .print {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.4rem 0.55rem;
  }
  /* --tint is how much of the colour shows, --lit how bright the hot spot and glow are. Off,
     it still shows enough colour to tell the category. */
  @property --tint {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  @property --lit {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  .lens {
    --tint: 60%;
    --c: color-mix(in srgb, var(--cat) var(--tint), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(var(--lit) * 0.6), var(--c));
    flex: none;
    width: 0.65rem;
    border-right: 1px solid var(--edge);
    border-radius: calc(0.5rem - 1px) 0 0 calc(0.5rem - 1px);
    background: radial-gradient(ellipse, var(--hot), var(--c) 75%);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.3),
      0 0 0.45rem color-mix(in srgb, var(--cat) var(--lit), transparent);
    transition:
      --tint 0.25s ease-out,
      --lit 0.25s ease-out;
  }
  .used .lens {
    --tint: 100%;
    --lit: 80%;
  }
  /* Name and icons on one line; the name ends in an ellipsis before the icons are squeezed. */
  .title {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
    --making-size: 0.75rem;
  }
  .title :global(.making) {
    color: color-mix(in srgb, var(--text-secondary) 60%, var(--text-primary));
  }
  .name {
    /* Pushes the icons to the right end of the line. */
    margin-right: auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 600;
    font-size: 0.95rem;
  }
  /* The light flares, so adding the same group again is seen too. */
  .added .lens {
    animation: added 0.6s ease-out;
  }
  @keyframes added {
    from {
      --lit: 100%;
      box-shadow: 0 0 1.1rem 0.35rem var(--cat);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lens {
      transition: none;
    }
    .added .lens {
      animation: none;
    }
  }
  small {
    /* Never squeezed, which would cut the tails of g and p. */
    flex: none;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 0.75rem;
    line-height: 1.3;
    /* Stronger than usual secondary text, to stay readable on the key. */
    color: color-mix(in srgb, var(--text-secondary) 60%, var(--text-primary));
  }
  /* A label stuck over the end of the second line, so it needs no room of its own. */
  em {
    position: absolute;
    right: 0.4rem;
    bottom: 0.4rem;
    padding: 0 0.35rem;
    border-radius: 0.2rem;
    background: color-mix(in srgb, var(--cat) 28%, var(--surface-1));
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--cat) 45%, var(--edge)),
      0 1px 2px rgb(0 0 0 / 0.25);
    font-style: normal;
    font-size: 0.7rem;
    font-weight: 600;
    line-height: 1.4;
    color: var(--text-primary);
  }
  /* Listed so it is known to be coming, but it cannot be added yet. */
  .group:disabled {
    cursor: default;
  }
  /* The key stays solid; only what is printed on it fades. */
  .group:disabled .print {
    opacity: 0.55;
  }
  .group:disabled .lens {
    --tint: 20%;
  }
  em.later {
    background: var(--surface-1);
    box-shadow: 0 0 0 1px var(--edge);
    font-weight: 500;
    color: var(--text-secondary);
  }
</style>
