<script module lang="ts">
  /** Row height of the grid the cards sit in (GroupList), and the gap below a card, in pixels. */
  const UNIT = 4;
  const GAP = 8;
  /** Grid rows a card of this height spans, so cards pack into columns without lining up. */
  export const rowSpan = (height: number) => Math.ceil((height + GAP) / UNIT);
</script>

<script lang="ts">
  // One group in the mix: a single volume, and a module per voice (channel). Modules
  // slot into a grid like devices in a rack: beds are one unit high, calls two.
  import { CATEGORIES, GROUPS_BY_ID } from '../data/catalogue';
  import { BED_ON, FREQUENCIES, FREQUENCY_LABELS, FREQUENCY_SHORT, follows, groupLeaders, isOn, voiceKey, type GroupState } from '../state/mix';
  import MuteButton from './MuteButton.svelte';
  import { player } from '../state/player.svelte';

  /** `height` is bound by GroupList, so Rearrange can keep each card's shape. */
  let { group, height = $bindable() }: { group: GroupState; height?: number } = $props();

  const catalogue = $derived(GROUPS_BY_ID.get(group.group)!);
  const category = $derived(CATEGORIES.find((c) => c.id === catalogue.category)!);
  const label = $derived(player.labels.get(group.id) ?? catalogue.name);
  const showCategory = $derived(catalogue.name !== category.name);
  const ready = $derived(catalogue.voices.filter((v) => player.canPlay(v.id)));
  const leaders = $derived(groupLeaders(player.groups, group));
  const later = $derived(catalogue.voices.filter((v) => !player.canPlay(v.id)).map((v) => v.name));

</script>

<li
  class={['group', { active: player.isGroupActive(group.id) }]}
  style="--cat: var(--cat-{catalogue.category}); grid-row: span {rowSpan(height ?? 0)}"
  bind:offsetHeight={height}
>
  <div class="head">
    <span class="swatch" aria-hidden="true"></span>
    <span class="names">
      {#if showCategory}<span class="category" title={category.name}>{category.name}</span>{/if}
      <span class="name" title={label}>{label}</span>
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

  <ul class="rack">
    {#each ready as voice (voice.id)}
      {@render module(voice.id, voice.name, voice.kind)}
    {/each}
    {#if leaders.length}
      <li>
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
      </li>
    {/if}
    {#if later.length}
      <li class="later">Coming later: {later.join(', ')}</li>
    {/if}
  </ul>
</li>

{#snippet module(id: string, name: string, kind: 'bed' | 'call')}
  {const key = $derived(voiceKey(group.id, id))}
  {const soloed = $derived(player.solo.includes(key))}
  {const on = $derived(isOn(group.channels[id]))}
  <li
    class={[
      'module',
      kind,
      { on, sounding: player.active.has(key), soloed, hushed: player.solo.length > 0 && !soloed },
    ]}
  >
    <!-- Pressing the name plays only this voice, plus any others picked the same way. -->
    <button
      class="channel-name"
      disabled={!on}
      aria-pressed={soloed}
      aria-label="Play only {label} {name}"
      title="Play only {name}"
      onclick={() => player.toggleSolo(key)}
    >
      <span class="dot" aria-hidden="true"></span>
      <span class="channel-label">{name}</span>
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
      <button
        class={['switch', { active: on }]}
        role="switch"
        aria-checked={on}
        aria-label="{label} {name}"
        onclick={() => player.setChannel(group.id, id, on ? 'off' : BED_ON)}
      >
        {on ? 'On' : 'Off'}
      </button>
    {/if}
  </li>
{/snippet}

<style>
  .group {
    /* Height of every control in the card: small, but still easy to hit with a finger. */
    --control: 2.1rem;
    align-self: start;
    list-style: none;
    padding: 0.35rem 0.5rem 0.5rem;
    border-radius: 0.6rem;
    background: var(--surface-2);
    display: grid;
    gap: 0.35rem;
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
  /* Labels stay on one line and end in an ellipsis, so every card head is the same height. */
  .category,
  .name,
  .channel-label {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .category {
    font-size: 0.7rem;
    color: var(--text-secondary);
  }
  .name {
    font-size: 0.95rem;
    font-weight: 600;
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
  .rack {
    list-style: none;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.25rem, 1fr));
    grid-auto-rows: minmax(var(--control), auto);
    /* Small modules move up into gaps left beside tall ones. */
    grid-auto-flow: dense;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
  }
  .rack > li {
    min-width: 0;
  }
  .module {
    display: grid;
    gap: 1px;
    border-radius: 0.4rem;
    overflow: hidden;
    background: var(--surface-1);
  }
  .module.bed {
    grid-template-columns: minmax(0, 1fr) 2.6rem;
  }
  .module.call {
    grid-row: span 2;
    grid-template-rows: 1fr 1fr;
  }
  .module button {
    min-width: 0;
    padding: 0;
    border: none;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.8rem;
  }
  .module button.active {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  /* Off is picked but not lit, so blue always means something is on. */
  .module:not(.on) .segments button.active {
    background: color-mix(in srgb, var(--text-primary) 22%, var(--surface-3));
    color: var(--text-primary);
  }
  .segments {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 1px;
  }
  .module .channel-name {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0 0.4rem;
    background: transparent;
    font-size: 0.85rem;
    line-height: 1.1;
    text-align: left;
  }
  .channel-name:disabled {
    cursor: default;
  }
  .module:not(.on) .channel-name {
    color: var(--text-secondary);
  }
  .module .channel-name:enabled:hover {
    background: var(--surface-3);
  }
  /* Inverted rather than blue, so it does not run into the blue buttons. */
  .module.soloed .channel-name,
  .module.soloed .channel-name:enabled:hover {
    background: var(--text-primary);
    color: var(--surface-1);
    font-weight: 600;
  }
  .module.hushed .channel-name {
    opacity: 0.7;
  }
  .dot {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--surface-3);
    transition: background 0.25s ease-out;
  }
  .on .dot {
    background: color-mix(in srgb, var(--cat) 45%, var(--surface-3));
  }
  .sounding .dot {
    background: var(--cat);
    box-shadow: 0 0 0.4rem var(--cat);
    transition-duration: 0.05s;
  }
  .follow {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: var(--control);
    padding: 0 0.3rem;
    font-size: 0.75rem;
    line-height: 1.1;
    color: var(--text-secondary);
  }
  .follow input {
    flex: none;
    width: 1rem;
    height: 1rem;
    margin: 0;
    accent-color: var(--accent);
  }
  .later {
    align-self: center;
    padding: 0 0.3rem;
    font-size: 0.7rem;
    line-height: 1.2;
    color: var(--text-secondary);
  }
  @media (prefers-reduced-motion: reduce) {
    .group,
    .dot {
      transition: none;
    }
  }
</style>
