<script lang="ts">
  // Recent calls, newest first, with a flag to report clips that need attention.
  // Has its own play/pause, so a call can be caught without scrolling back up.
  // A call picked on the chart is scrolled to and highlighted here.
  import { tick } from 'svelte';
  import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { eventId, reportText } from '../state/activity';
  import { player } from '../state/player.svelte';

  let copied = $state(false);
  let list: HTMLOListElement | undefined = $state();

  // Scrolls the list itself, not the page, so the chart stays where it is.
  $effect(() => {
    const id = player.focused;
    if (!id || !list) return;
    void tick().then(() => {
      const row = [...list!.children].find((el) => (el as HTMLElement).dataset.id === id) as HTMLElement | undefined;
      if (!row) return;
      const box = list!.getBoundingClientRect();
      const at = row.getBoundingClientRect();
      const target = list!.scrollTop + at.top - box.top - (box.height - at.height) / 2;
      list!.scrollTo({ top: target, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });

  /** Label for a reported clip, which belongs to a sound rather than a group copy. */
  const label = (id: string) => {
    const voice = VOICES_BY_ID.get(id);
    return voice ? voiceLabel(voice) : id;
  };
  const category = (id: string) => VOICES_BY_ID.get(id)?.category ?? 'wind';

  const ago = (time: number) => {
    const s = Math.max(0, Math.round(player.now - time));
    return s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportText(player.reports));
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      player.error = 'Could not copy to the clipboard.';
    }
  }
</script>

<section class="activity" aria-labelledby="activity-title">
  <header>
    <h2 id="activity-title">Activity log</h2>
    {#if player.reports.length}<span class="count">{player.reports.length} reported</span>{/if}
    <button class="toggle" onclick={() => player.toggle()} aria-label={player.toggleLabel}>
      <span aria-hidden="true">{player.playing ? '❚❚' : '▶'}</span>
      {player.toggleLabel}
    </button>
  </header>

  {#if player.reports.length}
    <section class="reports">
      <h3>Reported clips</h3>
      <ul>
        {#each player.reports as r (`${r.voice}:${r.clip}`)}
          <li>
            <span class="swatch" style="background: var(--cat-{category(r.voice)})" aria-hidden="true"></span>
            {label(r.voice)} · clip {r.clip}
            {#if r.sourceStart !== undefined}<small>at {r.sourceStart} s in source</small>{/if}
          </li>
        {/each}
      </ul>
      <div class="actions">
        <button onclick={copy}>{copied ? 'Copied' : 'Copy report'}</button>
        <button class="quiet" onclick={() => player.clearReports()}>Clear</button>
      </div>
    </section>
  {/if}

  {#if player.log.length}
    <ol class="log" bind:this={list}>
      {#each player.log as e (eventId(e))}
        <li data-id={eventId(e)} class={{ focused: player.focused === eventId(e) }} style="--cat: var(--cat-{category(e.sound)})">
          <span class="swatch" style="background: var(--cat-{category(e.sound)})" aria-hidden="true"></span>
          <span class="what">
            {player.eventLabel(e)}
            <small>clip {e.clip + 1}</small>
          </span>
          <time>{ago(e.time)}</time>
          <button
            class={['flag', { on: player.replaying === eventId(e) }]}
            aria-pressed={player.replaying === eventId(e)}
            aria-label="Replay {player.eventLabel(e)} clip {e.clip + 1}"
            onclick={() => player.replay(e)}
          >
            {player.replaying === eventId(e) ? 'Stop' : 'Replay'}
          </button>
          <button
            class={['flag', { on: player.isReported(e) }]}
            aria-pressed={player.isReported(e)}
            aria-label="Report {player.eventLabel(e)} clip {e.clip + 1}"
            onclick={() => player.toggleReport(e)}
          >
            {player.isReported(e) ? 'Reported' : 'Report'}
          </button>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="empty">Calls appear here as they play. Beds play continuously and are not listed. Tap a call on the chart to find it here.</p>
  {/if}
</section>

<style>
  .activity {
    border-radius: 0.75rem;
    background: var(--surface-2);
    padding: 0 0.75rem;
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 3rem;
  }
  h2 {
    margin: 0;
    font-size: 1rem;
  }
  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-left: auto;
    min-height: 2.5rem;
    padding: 0 1rem;
    border: none;
    border-radius: 1.25rem;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .count {
    font-size: 0.8rem;
    font-weight: 500;
    padding: 0.1rem 0.5rem;
    border-radius: 1rem;
    background: var(--surface-3);
    color: var(--text-primary);
  }
  h3 {
    margin: 0.25rem 0;
    font-size: 0.9rem;
  }
  ul,
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .reports {
    padding-bottom: 0.75rem;
    border-bottom: 1px solid var(--border);
    margin-bottom: 0.5rem;
  }
  .reports li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.2rem 0;
    font-size: 0.9rem;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .actions button,
  .flag {
    min-height: 2.5rem;
    padding: 0 0.9rem;
    border: 1px solid var(--border);
    border-radius: 1.25rem;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  .quiet {
    color: var(--text-secondary);
  }
  .log {
    max-height: 18rem;
    overflow-y: auto;
    padding-bottom: 0.75rem;
  }
  .log li {
    border-radius: 0.4rem;
    box-shadow: inset 0 0 0 2px transparent;
    transition: box-shadow 0.6s ease-out, background 0.6s ease-out;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.25rem 0.35rem;
    font-size: 0.9rem;
  }
  /* Picked on the chart. */
  .log li.focused {
    background: color-mix(in srgb, var(--cat) 15%, transparent);
    box-shadow: inset 0 0 0 2px var(--cat);
    transition-duration: 0.1s;
  }
  @media (prefers-reduced-motion: reduce) {
    .log li {
      transition: none;
    }
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  small {
    color: var(--text-secondary);
    margin-left: 0.3rem;
  }
  time {
    color: var(--text-secondary);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .flag {
    min-height: 2.25rem;
    font-size: 0.8rem;
  }
  .flag.on {
    background: var(--text-primary);
    color: var(--surface-1);
    border-color: var(--text-primary);
  }
  .swatch {
    flex: none;
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 0.2rem;
  }
  .empty {
    margin: 0 0 0.75rem;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
</style>
