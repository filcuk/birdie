<script lang="ts">
  // What Birdie aims for, then who made the sounds, side by side like film credits: each author with links to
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

<Modal bind:open title="About">
  <div class="about">
    <p>Birdie plays a natural soundscape for indoor cats. It aims never to play the same sequence twice, or to let you hear a recording go round and round.</p>
    <p>Every recorded clip was carefully reviewed: the source checked, the clip listened to, and anything doubtful left out. Birds sing whole phrases, at the pace of their species.</p>
    <p>The synthesised sounds, such as the wind, are generated from scratch on your device, with no recording behind them.</p>
    <p>What plays, and when, is chosen at random as you listen. A clip can come back, but at another moment and a little different each time.</p>
    <a class="repo" href="https://github.com/filcuk/birdie" target="_blank" rel="noopener">
      <!-- GitHub's own mark, from Octicons (MIT licence, credited below); Lucide has no brand icons. -->
      <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" /></svg>
      filcuk/birdie
    </a>
  </div>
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

  <h3>Icons and lettering</h3>
  <p class="intro">Icons from <a href="https://lucide.dev/" target="_blank" rel="noopener">Lucide</a>, <a href="licences/lucide.txt" target="_blank" rel="noopener">ISC licence</a> (those that come from Feather are under the MIT licence in the same file). GitHub’s mark from <a href="https://primer.style/octicons/" target="_blank" rel="noopener">Octicons</a>, <a href="licences/octicons.txt" target="_blank" rel="noopener">MIT licence</a>. The print on the cassettes is <a href="https://github.com/playbeing/dinish" target="_blank" rel="noopener">DINish</a> by the DINish Project Authors and the handwriting <a href="https://fonts.google.com/specimen/Patrick+Hand" target="_blank" rel="noopener">Patrick Hand</a> by Patrick Wagesreiter, with Cyrillic letters from <a href="https://github.com/googlefonts/caveat" target="_blank" rel="noopener">Caveat</a> by Impallari Type, all under the SIL Open Font License (<a href="licences/dinish.txt" target="_blank" rel="noopener">DINish</a>, <a href="licences/patrick-hand.txt" target="_blank" rel="noopener">Patrick Hand</a>, <a href="licences/caveat.txt" target="_blank" rel="noopener">Caveat</a>).</p>
</Modal>

{#snippet end(word: string, sounds: string[])}
  <span class="tail">{word}{#each makingsOf(sounds) as m (m)}<MakingIcon kind={m} />{/each}</span>
{/snippet}

<style>
  .about {
    display: grid;
    gap: 0.5rem;
    padding-bottom: 0.9rem;
    border-bottom: 1px solid var(--border);
    font-size: 0.9rem;
    line-height: 1.45;
    text-wrap: pretty;
  }
  .about p {
    margin: 0;
  }
  .repo {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: 0.4rem;
  }
  .repo svg {
    flex: none;
    width: 1.15em;
    height: 1.15em;
  }
  h3 {
    margin: 0.75rem 0 0.1rem;
    font-size: 0.95rem;
    text-align: center;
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
