<script lang="ts">
  // One group in the mix: a single volume, and a row per voice (channel).
  import { CATEGORIES, GROUPS_BY_ID } from '../data/catalogue';
  import { BED_ON, FREQUENCIES, FREQUENCY_LABELS, FREQUENCY_SHORT, follows, groupLeaders, isOn, voiceKey, type GroupState } from '../state/mix';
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
    <button class="remove" onclick={() => player.remove(group.id)} aria-label="Remove {label}">×</button>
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
            aria-label={FREQUENCY_LABELS[f]}
            class={{ active: (group.channels[id] ?? 'off') === f }}
            onclick={() => player.setChannel(group.id, id, f)}
          >
            {FREQUENCY_SHORT[f]}
          </button>
        {/each}
      </div>
    {:else}
      <div class="segments" role="radiogroup" aria-label="{label} {name}">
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
    /* Height of every control in the card: small, but still easy to hit with a finger. */
    --control: 2.1rem;
    list-style: none;
    padding: 0.35rem 0.5rem;
    border-radius: 0.6rem;
    background: var(--surface-2);
    display: grid;
    gap: 0.2rem;
    box-shadow: inset 0 0 0 2px transparent;
    transition: box-shadow 0.25s ease-out;
  }
  @media (pointer: fine) {
    .group {
      --control: 1.75rem;
    }
  }
  /* Lit in the category colour while any of its voices is sounding. */
  .group.active {
    box-shadow: inset 0 0 0 2px var(--cat);
    transition-duration: 0.05s;
  }
  /* Fixed columns, so the sliders line up from card to card. */
  .head {
    display: grid;
    grid-template-columns: 0.4rem 6.25rem minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.5rem;
  }
  .swatch {
    height: 1.7rem;
    border-radius: 0.2rem;
    background: var(--cat);
  }
  .group.active .swatch {
    box-shadow: 0 0 0.5rem var(--cat);
  }
  .names {
    display: grid;
    min-width: 0;
    line-height: 1.15;
  }
  .category {
    font-size: 0.7rem;
    color: var(--text-secondary);
  }
  .name {
    font-size: 0.95rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .remove {
    width: 2rem;
    height: var(--control);
    margin-left: -0.25rem;
    padding: 0;
    border: none;
    border-radius: 0.4rem;
    background: transparent;
    color: var(--text-secondary);
    font-size: 1.3rem;
    line-height: 1;
  }
  .level {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .level.muted {
    opacity: 0.5;
  }
  .level input {
    flex: 1;
    min-width: 0;
    height: var(--control);
    margin: 0;
    accent-color: var(--accent);
  }
  output {
    width: 1.8rem;
    text-align: right;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }
  /* On a phone the slider needs the room more than its number does. */
  @media (max-width: 30rem) {
    output {
      display: none;
    }
  }
  .channels {
    display: grid;
    gap: 0.2rem;
    margin: 0;
    padding: 0;
  }
  .channel {
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .later summary {
    padding: 0.2rem 0;
    font-size: 0.75rem;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .channel.silent .channel-name {
    opacity: 0.6;
  }
  .dot {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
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
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    min-height: var(--control);
    margin-left: -0.35rem;
    padding: 0 0.5rem 0 0.35rem;
    border: none;
    border-radius: 0.4rem;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.9rem;
    line-height: 1.1;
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
    font-size: 0.7rem;
    color: var(--text-secondary);
  }
  .segments {
    flex: none;
    display: flex;
    gap: 1px;
    border-radius: 0.4rem;
    overflow: hidden;
  }
  .segments button {
    width: 2.6rem;
    height: var(--control);
    padding: 0;
    border: none;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.8rem;
  }
  .segments button.active {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .follow {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: var(--control);
    font-size: 0.8rem;
    color: var(--text-secondary);
  }
  .follow input {
    width: 1rem;
    height: 1rem;
    margin: 0;
    accent-color: var(--accent);
  }
  @media (prefers-reduced-motion: reduce) {
    .group,
    .dot {
      transition: none;
    }
  }
</style>
