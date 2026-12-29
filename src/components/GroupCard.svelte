<script lang="ts">
  // One group in the mix: a single volume, and a row per voice (channel).
  import { CATEGORIES, GROUPS_BY_ID } from '../data/catalogue';
  import { BED_ON, FREQUENCIES, FREQUENCY_LABELS, follows, groupLeaders, isOn, voiceKey, type GroupState } from '../state/mix';
  import MuteButton from './MuteButton.svelte';
  import { player } from '../state/player.svelte';

  let { group }: { group: GroupState } = $props();

  const catalogue = $derived(GROUPS_BY_ID.get(group.group)!);
  const category = $derived(CATEGORIES.find((c) => c.id === catalogue.category)!);
  const label = $derived(player.labels.get(group.id) ?? catalogue.name);
  const showCategory = $derived(catalogue.name !== category.name);
  const ready = $derived(catalogue.voices.filter((v) => player.canPlay(v.id)));
  const leaders = $derived(groupLeaders(player.groups, group));
  const later = $derived(catalogue.voices.filter((v) => !player.canPlay(v.id)));
</script>

<li
  class={['group', { active: player.isGroupActive(group.id) }]}
  style="--cat: var(--cat-{catalogue.category})"
>
  <div class="head">
    <span class="swatch" aria-hidden="true"></span>
    <span class="names">
      {#if showCategory}<span class="category">{category.name}</span>{/if}
      <span class="name">{label}</span>
    </span>
    <button class="remove" onclick={() => player.remove(group.id)} aria-label="Remove {label}">×</button>
  </div>

  <div class="volume">
    <label class={['level', { muted: group.muted }]}>
      <span class="visually-hidden">Volume for {label}</span>
      <input
        type="range"
        min="0"
        max="100"
        value={group.level}
        oninput={(e) => player.setLevel(group.id, +e.currentTarget.value)}
      />
      <output>{group.level}</output>
    </label>
    <MuteButton muted={group.muted ?? false} {label} onclick={() => player.toggleGroupMuted(group)} />
  </div>

  {#if leaders.length}
    <label class="follow">
      <input
        type="checkbox"
        checked={follows(group)}
        onchange={(e) => player.setFollow(group.id, e.currentTarget.checked)}
      />
      <span>
        <span class="visually-hidden">{label}: </span>Follow {leaders
          .map((l) => player.keyLabel(l.key, l.voice))
          .join(', ')}
      </span>
    </label>
  {/if}

  <ul class="channels">
    {#each ready as voice (voice.id)}
      {@render channel(voice.id, voice.name, voice.kind)}
    {/each}
  </ul>
  {#if later.length}
    <details class="later">
      <summary>{later.length} more coming later</summary>
      <ul class="channels">
        {#each later as voice (voice.id)}
          {@render channel(voice.id, voice.name, voice.kind)}
        {/each}
      </ul>
    </details>
  {/if}
</li>

{#snippet channel(id: string, name: string, kind: 'bed' | 'call')}
  {const key = $derived(voiceKey(group.id, id))}
  {const soloed = $derived(player.solo.includes(key))}
  <li
    class={[
      'channel',
      {
        silent: !player.canPlay(id),
        on: isOn(group.channels[id]),
        sounding: player.active.has(key),
        soloed,
        hushed: player.solo.length > 0 && !soloed,
      },
    ]}
  >
    <!-- Pressing the name plays only this voice, plus any others picked the same way. -->
    <button
      class="channel-name"
      disabled={!player.canPlay(id) || !isOn(group.channels[id])}
      aria-pressed={soloed}
      aria-label="Play only {label} {name}"
      title="Play only this"
      onclick={() => player.toggleSolo(key)}
    >
      <span class="dot" aria-hidden="true"></span>
      {name}
      {#if !player.canPlay(id)}<small>not yet</small>{/if}
      {#if soloed}<small class="only">Only</small>{/if}
    </button>
    {#if kind === 'call'}
      <div class="segments" role="radiogroup" aria-label="How often: {label} {name}">
        {#each FREQUENCIES as f (f)}
          <button
            role="radio"
            aria-checked={(group.channels[id] ?? 'off') === f}
            class={{ active: (group.channels[id] ?? 'off') === f }}
            onclick={() => player.setChannel(group.id, id, f)}
          >
            {FREQUENCY_LABELS[f]}
          </button>
        {/each}
      </div>
    {:else}
      <div class="segments two" role="radiogroup" aria-label="{label} {name}">
        <button
          role="radio"
          aria-checked={!isOn(group.channels[id])}
          class={{ active: !isOn(group.channels[id]) }}
          onclick={() => player.setChannel(group.id, id, 'off')}
        >
          Off
        </button>
        <button
          role="radio"
          aria-checked={isOn(group.channels[id])}
          class={{ active: isOn(group.channels[id]) }}
          onclick={() => player.setChannel(group.id, id, BED_ON)}
        >
          On
        </button>
      </div>
    {/if}
  </li>
{/snippet}

<style>
  .group {
    list-style: none;
    padding: 0.75rem;
    border-radius: 0.75rem;
    background: var(--surface-2);
    display: grid;
    gap: 0.5rem;
    box-shadow: inset 0 0 0 2px transparent;
    transition: box-shadow 0.25s ease-out;
  }
  /* Lit in the category colour while any of its voices is sounding. */
  .group.active {
    box-shadow: inset 0 0 0 2px var(--cat);
    transition-duration: 0.05s;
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
    background: var(--cat);
  }
  .group.active .swatch {
    box-shadow: 0 0 0.6rem var(--cat);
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
  .volume {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
  }
  .level.muted {
    opacity: 0.5;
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
  .channels {
    display: grid;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
  }
  .channel {
    list-style: none;
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0.3rem 0.5rem;
  }
  .later summary {
    min-height: 2.25rem;
    display: flex;
    align-items: center;
    font-size: 0.85rem;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .channel.silent .channel-name {
    opacity: 0.6;
  }
  .dot {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: var(--surface-3);
    transition: background 0.25s ease-out;
  }
  .channel.on .dot {
    background: color-mix(in srgb, var(--cat) 45%, var(--surface-3));
  }
  .channel.sounding .dot {
    background: var(--cat);
    box-shadow: 0 0 0.4rem var(--cat);
    transition-duration: 0.05s;
  }
  .channel-name {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    margin-left: -0.5rem;
    padding: 0 0.75rem 0 0.5rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.95rem;
    text-align: left;
  }
  .channel-name:disabled {
    cursor: default;
  }
  .channel-name:enabled:hover {
    background: var(--surface-3);
  }
  .channel.soloed .channel-name {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .channel.soloed small {
    color: inherit;
  }
  .channel.hushed .channel-name {
    opacity: 0.5;
  }
  small {
    font-size: 0.75rem;
    color: var(--text-secondary);
  }
  .segments {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    border-radius: 0.5rem;
    overflow: hidden;
  }
  /* Beds: a small On/Off on the name's row. */
  .segments.two {
    grid-column: 2;
    grid-template-columns: repeat(2, 3.5rem);
  }
  .follow {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  .follow input {
    width: 1.2rem;
    height: 1.2rem;
    margin: 0;
    accent-color: var(--accent);
  }
  .segments button {
    min-height: 2.75rem;
    border: none;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
  }
  .segments button.active {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  @media (prefers-reduced-motion: reduce) {
    .group,
    .dot {
      transition: none;
    }
  }
</style>
