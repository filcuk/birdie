<script lang="ts">
  // Who made the sounds, side by side like film credits: each author with links to
  // their recordings and the licence, then which sounds are synthesised.
  import CloseButton from './CloseButton.svelte';
  import MakingIcon from './MakingIcon.svelte';
  import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { creditsByAuthor, creditsFor, makingsOf, SOUNDS } from '../data/sounds';
  import { closeOnBackground } from './dialog';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  const label = (id: string) => {
    const voice = VOICES_BY_ID.get(id);
    return voice ? voiceLabel(voice) : id;
  };

  /** Names of sounds, each group named once: "Rain · Light rain, Dripping". */
  function names(ids: string[]) {
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const [group, ...voice] = label(id).split(' · ');
      groups.set(group, [...(groups.get(group) ?? []), ...voice]);
    }
    return [...groups].map(([group, voices]) => (voices.length ? `${group} · ${voices.join(', ')}` : group));
  }

  /** The text up to its last word, and the last word, which keeps the icons after it on its line. */
  const lastWord = (text: string): [string, string] => {
    const i = text.lastIndexOf(' ') + 1;
    return [text.slice(0, i), text.slice(i)];
  };

  const authors = creditsByAuthor(SOUNDS);
  const synthesised = SOUNDS.filter((s) => !creditsFor(s).length);
</script>

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (open = false)} aria-labelledby="credits-title">
  <header>
    <h2 id="credits-title">Credits</h2>
    <CloseButton onclick={() => (open = false)} />
  </header>

  <h3>Recordings</h3>
  <p class="intro">From <a href="https://freesound.org/" target="_blank" rel="noopener">Freesound</a> and <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a>, played as short clips <MakingIcon kind="recorded" hidden /> or arranged into new sound from single pieces <MakingIcon kind="arranged" hidden />. Thank you to the recordists.</p>
  <ul>
    {#each authors as a (`${a.author}|${a.licence}`)}
      <li>
        <span class="author">{a.author}</span>
        {#each a.works as w (w.source)}
          {const [head, tail] = $derived(lastWord(names(w.sounds).join('; ')))}
          <a href={w.source} target="_blank" rel="noopener"
            >{head}<span class="tail">{tail}{#each makingsOf(w.sounds) as m (m)}<MakingIcon kind={m} />{/each}</span></a
          >
        {/each}
        <small>{a.licence}</small>
      </li>
    {/each}
  </ul>

  <h3>Synthesised</h3>
  <p class="intro">Made by Birdie as it plays <MakingIcon kind="synthesised" hidden />, so they never repeat exactly.</p>
  <p class="list">
    {#each names(synthesised.map((s) => s.id)) as line (line)}<span>{line}</span>{/each}
  </p>

  <h3>Icons</h3>
  <p class="intro">Speaker, close, recording, arranged and synthesised icons from <a href="https://lucide.dev/" target="_blank" rel="noopener">Lucide</a>, <a href="licences/lucide.txt" target="_blank" rel="noopener">ISC licence</a> (the close icon comes from Feather, under the MIT licence in the same file).</p>
</dialog>

<style>
  dialog {
    width: min(36rem, 100vw);
    max-height: 90vh;
    margin: auto auto 0;
    padding: 0 1rem 1.5rem;
    border: none;
    border-radius: 1rem 1rem 0 0;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  @media (min-width: 40rem) {
    dialog {
      margin: auto;
      border-radius: 1rem;
    }
  }
  /* Title in the middle, balanced by an empty column the width of the close button. */
  header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: grid;
    grid-template-columns: 2.5rem 1fr 2.5rem;
    align-items: center;
    padding: 0.75rem 0 0.5rem;
    background: var(--surface-1);
  }
  h2 {
    grid-column: 2;
    margin: 0;
    font-size: 1.2rem;
    text-align: center;
  }
  h3 {
    margin: 0.75rem 0 0.1rem;
    font-size: 0.95rem;
    text-align: center;
  }
  h3:first-of-type {
    margin-top: 0;
  }
  .intro {
    margin: 0 0 0.6rem;
    font-size: 0.8rem;
    line-height: 1.35;
    text-align: center;
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.6rem 0.75rem;
  }
  li {
    flex: 0 1 8.5rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    font-size: 0.8rem;
    line-height: 1.35;
    text-align: center;
  }
  .author {
    max-width: 100%;
    font-size: 0.9rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  /* The icons stay on the line of the last word, so a link that wraps never leaves them alone. */
  .tail {
    white-space: nowrap;
  }
  .tail :global(.making) {
    margin-left: 0.25rem;
    color: var(--text-secondary);
  }
  .tail :global(.making),
  .intro :global(.making) {
    vertical-align: -0.1em;
  }
  small {
    font-size: 0.7rem;
    color: var(--text-secondary);
  }
  a {
    color: var(--accent);
  }
  @media (hover: hover) {
    a:hover {
      color: var(--text-primary);
    }
  }
  a:active {
    color: var(--text-primary);
  }
  .list {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 1rem;
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.35;
    text-align: center;
  }
</style>
