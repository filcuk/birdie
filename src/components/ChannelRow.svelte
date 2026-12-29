<script lang="ts">
  import { CATEGORIES, VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { FREQUENCIES, FREQUENCY_LABELS, type ChannelState } from '../state/mix';
  import { player } from '../state/player.svelte';

  let { channel }: { channel: ChannelState } = $props();

  const voice = $derived(VOICES_BY_ID.get(channel.voice)!);
  const category = $derived(CATEGORIES.find((c) => c.id === voice.category)!);
  const playable = $derived(player.canPlay(channel.voice));
  const label = $derived(voiceLabel(voice));
</script>

<li
  class={['channel', { silent: !playable, active: player.active.has(channel.voice) }]}
  style="--cat: var(--cat-{voice.category})"
>
  <div class="head">
    <span class="swatch" style="background: var(--cat-{voice.category})" aria-hidden="true"></span>
    <span class="names">
      <span class="category">{category.name}</span>
      <span class="name">{label}</span>
    </span>
    {#if !playable}<span class="badge">Not available yet</span>{/if}
    <button class="remove" onclick={() => player.remove(channel.voice)} aria-label="Remove {label}">×</button>
  </div>

  <label class="level">
    <span class="visually-hidden">Level for {label}</span>
    <input
      type="range"
      min="0"
      max="100"
      value={channel.level}
      oninput={(e) => player.setLevel(channel.voice, +e.currentTarget.value)}
    />
    <output>{channel.level}</output>
  </label>

  {#if voice.kind === 'call'}
    <div class="frequency" role="radiogroup" aria-label="How often: {label}">
      {#each FREQUENCIES as f (f)}
        <button
          role="radio"
          aria-checked={channel.frequency === f}
          class={{ active: channel.frequency === f }}
          onclick={() => player.setFrequency(channel.voice, f)}
        >
          {FREQUENCY_LABELS[f]}
        </button>
      {/each}
    </div>
  {/if}
</li>

<style>
  .channel {
    list-style: none;
    padding: 0.75rem;
    border-radius: 0.75rem;
    background: var(--surface-2);
    display: grid;
    gap: 0.5rem;
    box-shadow: inset 0 0 0 2px transparent;
    transition: box-shadow 0.25s ease-out;
  }
  /* Lit in the category colour while this voice is sounding. */
  .channel.active {
    box-shadow: inset 0 0 0 2px var(--cat);
    transition-duration: 0.05s;
  }
  .channel.active .swatch {
    box-shadow: 0 0 0.6rem var(--cat);
  }
  @media (prefers-reduced-motion: reduce) {
    .channel {
      transition: none;
    }
  }
  .silent .names,
  .silent .level,
  .silent .frequency {
    opacity: 0.55;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .swatch {
    flex: none;
    width: 0.9rem;
    height: 2.2rem;
    border-radius: 0.25rem;
  }
  .names {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  .category {
    font-size: 0.8rem;
    color: var(--text-secondary);
  }
  .name {
    font-weight: 600;
  }
  .badge {
    font-size: 0.75rem;
    padding: 0.15rem 0.5rem;
    border-radius: 1rem;
    border: 1px solid var(--border);
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .remove {
    flex: none;
    width: 2.75rem;
    height: 2.75rem;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--text-secondary);
    font-size: 1.5rem;
  }
  .level {
    display: grid;
    grid-template-columns: 1fr 2.5rem;
    align-items: center;
    gap: 0.5rem;
  }
  .level input {
    width: 100%;
    height: 2.75rem;
    accent-color: var(--accent);
  }
  output {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }
  .frequency {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    border-radius: 0.5rem;
    overflow: hidden;
  }
  .frequency button {
    min-height: 2.75rem;
    border: none;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
  }
  .frequency button.active {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
