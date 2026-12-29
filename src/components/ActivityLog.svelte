<script lang="ts">
  // Recent calls, newest first, with a flag to report clips that need attention.
  import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { reportText } from '../state/activity';
  import { player } from '../state/player.svelte';

  let copied = $state(false);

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

<details class="activity">
  <summary>
    Activity log
    {#if player.reports.length}<span class="count">{player.reports.length} reported</span>{/if}
  </summary>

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
    <ol class="log">
      {#each player.log as e (`${e.key}:${e.time}`)}
        <li>
          <span class="swatch" style="background: var(--cat-{category(e.sound)})" aria-hidden="true"></span>
          <span class="what">
            {player.eventLabel(e)}
            <small>clip {e.clip + 1}</small>
          </span>
          <time>{ago(e.time)}</time>
          <button
            class={['flag', { on: player.replaying === `${e.key}:${e.time}` }]}
            aria-pressed={player.replaying === `${e.key}:${e.time}`}
            aria-label="Replay {player.eventLabel(e)} clip {e.clip + 1}"
            onclick={() => player.replay(e)}
          >
            {player.replaying === `${e.key}:${e.time}` ? 'Stop' : 'Replay'}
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
    <p class="empty">Calls appear here as they play. Beds play continuously and are not listed.</p>
  {/if}
</details>

<style>
  .activity {
    border-radius: 0.75rem;
    background: var(--surface-2);
    padding: 0 0.75rem;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 2.75rem;
    cursor: pointer;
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
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.25rem 0;
    font-size: 0.9rem;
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
