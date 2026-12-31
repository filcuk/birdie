<script lang="ts">
  // Who made the sounds, side by side like film credits: each author with links to
  // their recordings and the licence, then which sounds are synthesised.
  import MakingIcon from './MakingIcon.svelte';
  import Modal from './Modal.svelte';
  import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { creditsByAuthor, creditsFor, makingsOf, SOUNDS } from '../data/sounds';

  let { open = $bindable(false) }: { open?: boolean } = $props();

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

  /** An author's recordings, those of the same sounds together. */
  function folded(works: { source: string; sounds: string[] }[]) {
    const lines = new Map<string, { sounds: string[]; sources: string[] }>();
    for (const w of works) {
      const text = names(w.sounds).join('; ');
      const line = lines.get(text);
      if (line) {
        line.sources.push(w.source);
        line.sounds = [...new Set([...line.sounds, ...w.sounds])];
      } else lines.set(text, { sounds: w.sounds, sources: [w.source] });
    }
    return [...lines].map(([text, line]) => ({ text, ...line }));
  }

  const authors = creditsByAuthor(SOUNDS).map((a) => ({ ...a, lines: folded(a.works) }));
  const synthesised = SOUNDS.filter((s) => !creditsFor(s).length);
</script>

<Modal bind:open title="Credits">
  <h3>Recordings</h3>
  <p class="intro">From <a href="https://freesound.org/" target="_blank" rel="noopener">Freesound</a> and <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a>, played as short clips <MakingIcon kind="recorded" hidden /> or arranged into new sound from single pieces <MakingIcon kind="arranged" hidden />. Thank you to the recordists.</p>
  <ul>
    {#each authors as a (`${a.author}|${a.licence}`)}
      <li>
        <span class="author">{a.author}</span>
        {#each a.lines as line (line.text)}
          {const [head, tail] = $derived(lastWord(line.text))}
          {#if line.sources.length === 1}
            <a href={line.sources[0]} target="_blank" rel="noopener">{head}{@render end(tail, line.sounds)}</a>
          {:else}
            <span>{head}{@render end(tail, line.sounds)}</span>
            <span class="numbers">
              {#each line.sources as source, i (source)}
                <a href={source} target="_blank" rel="noopener" aria-label="{line.text}, recording {i + 1}">{i + 1}</a>
              {/each}
            </span>
          {/if}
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
  <p class="intro">Icons from <a href="https://lucide.dev/" target="_blank" rel="noopener">Lucide</a>, <a href="licences/lucide.txt" target="_blank" rel="noopener">ISC licence</a> (those that come from Feather are under the MIT licence in the same file).</p>
</Modal>

{#snippet end(word: string, sounds: string[])}
  <span class="tail">{word}{#each makingsOf(sounds) as m (m)}<MakingIcon kind={m} />{/each}</span>
{/snippet}

<style>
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
    /* Read down each column, so a long entry leaves no gap beside it. */
    columns: 3 7rem;
    column-gap: 0.75rem;
  }
  li {
    break-inside: avoid;
    padding-bottom: 0.7rem;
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
  /* Several recordings of the same sound: a numbered link to each. */
  .numbers {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
  }
  .numbers a {
    min-width: 1rem;
    padding: 0.15rem 0.25rem;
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
