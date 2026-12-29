<script lang="ts">
  // Who made the sounds: every recording with author, link and licence, and which sounds are synthesised.
  import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { SOUNDS } from '../data/sounds';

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

  const recorded = SOUNDS.filter((s) => s.type === 'call' && s.files.length > 0);
  const synthesised = SOUNDS.filter((s) => s.type === 'bed' || !s.files.length);
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="credits-title">
  <header>
    <h2 id="credits-title">Credits</h2>
    <button class="close" onclick={() => (open = false)} aria-label="Close">×</button>
  </header>

  <h3>Recordings</h3>
  <p class="intro">From <a href="https://freesound.org/" target="_blank" rel="noopener">Freesound</a> and <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a>, cut into short clips for Birdie. Thank you to the recordists.</p>
  <ul>
    {#each recorded as s (s.id)}
      {#if s.type === 'call'}
        {#each s.credits as c (c.source)}
          <li>
            <span class="what">{label(s.id)}</span>
            <span class="who">
              <a href={c.source} target="_blank" rel="noopener">{c.author}</a> · {c.licence}
            </span>
          </li>
        {/each}
      {/if}
    {/each}
  </ul>

  <h3>Synthesised</h3>
  <p class="intro">Made by Birdie as it plays, so they never repeat exactly.</p>
  <p class="list">{synthesised.map((s) => label(s.id)).join(', ')}</p>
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
  dialog::backdrop {
    background: rgb(0 0 0 / 0.45);
  }
  header {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 0;
    background: var(--surface-1);
  }
  h2 {
    margin: 0;
    font-size: 1.2rem;
  }
  .close {
    width: 2.75rem;
    height: 2.75rem;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 1.5rem;
  }
  h3 {
    margin: 1rem 0 0.25rem;
    font-size: 1rem;
  }
  .intro {
    margin: 0 0 0.5rem;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  li {
    display: grid;
  }
  .what {
    font-weight: 600;
  }
  .who {
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  a {
    color: var(--accent);
  }
  .list {
    margin: 0;
    font-size: 0.9rem;
  }
</style>
