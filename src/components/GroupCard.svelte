<script module lang="ts">
  /** Row height of the grid the cards sit in (GroupList), and the gap below a card, in pixels. */
  const UNIT = 4;
  const GAP = 8;
  /** Grid rows a card of this height spans, so cards pack into columns without lining up. */
  export const rowSpan = (height: number) => Math.ceil((height + GAP) / UNIT);
</script>

<script lang="ts">
  // One group in the mix: a single volume, and a module per voice (channel). Modules
  // slot into a grid like devices in a rack, each one unit high with a single switch.
  // Pressing a call's switch lays its settings over the card for a moment; if it was
  // off, that also brings back its last setting.
  import { CATEGORIES, GROUPS_BY_ID, VOICES_BY_ID } from '../data/catalogue';
  import { BED_ON, FREQUENCIES, FREQUENCY_LABELS, FREQUENCY_SHORT, follows, groupLeaders, isOn, voiceKey, type Frequency, type GroupState } from '../state/mix';
  import MuteButton from './MuteButton.svelte';
  import { player } from '../state/player.svelte';
  import { displayLevel } from './visualiser';

  /** `height` is bound by GroupList, so Rearrange can keep each card's shape. */
  let { group, height = $bindable() }: { group: GroupState; height?: number } = $props();

  /** How long the settings stay open when left alone, and after one is picked. */
  const COLLAPSE_MS = 3000;
  const PICKED_MS = 700;

  const catalogue = $derived(GROUPS_BY_ID.get(group.group)!);
  const category = $derived(CATEGORIES.find((c) => c.id === catalogue.category)!);
  const label = $derived(player.labels.get(group.id) ?? catalogue.name);
  const showCategory = $derived(catalogue.name !== category.name);
  const ready = $derived(catalogue.voices.filter((v) => player.canPlay(v.id)));
  const leaders = $derived(groupLeaders(player.groups, group));
  const leaderNames = $derived(leaders.map((l) => player.keyLabel(l.key, l.voice)).join(', '));
  const leaderCategory = $derived(leaders.length ? VOICES_BY_ID.get(leaders[0].voice)?.category : undefined);
  const following = $derived(follows(group));
  const later = $derived(catalogue.voices.filter((v) => !player.canPlay(v.id)).map((v) => v.name));

  /** The call whose settings are laid over the card. */
  let expanded: string | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rack: HTMLUListElement;

  function collapseLater(ms = COLLAPSE_MS) {
    clearTimeout(timer);
    timer = setTimeout(() => (expanded = null), ms);
  }

  /** A call that is on stays as it is; Off is one of the settings. */
  function openOptions(id: string, on: boolean) {
    if (!on) player.setChannel(group.id, id, player.lastSetting(group.id, id));
    expanded = id;
    collapseLater();
  }

  function pick(id: string, f: Frequency) {
    player.setChannel(group.id, id, f);
    if (f === 'off') expanded = null;
    else collapseLater(PICKED_MS);
  }

  function closeOptions(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !expanded) return;
    const id = expanded;
    expanded = null;
    rack.querySelector<HTMLElement>(`[data-voice="${id}"] .switch`)?.focus();
  }

  // A press anywhere else closes the settings straight away.
  $effect(() => {
    if (!expanded) return;
    const id = expanded;
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest(`[data-voice="${id}"]`)) expanded = null;
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  });
  $effect(() => () => clearTimeout(timer));

  /** 0–1: how strongly the leader is moving now, scaled to its own recent range. */
  let activity = $state(0);
  $effect(() => {
    if (!following || !leaders.length || player.status !== 'playing') {
      activity = 0;
      return;
    }
    const keys = leaders.map((l) => l.key);
    let low = 1;
    let high = 0;
    let frame = 0;
    let last = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - last < 50) return;
      last = t;
      const levels = player.engine.levels();
      const level = Math.max(...keys.map((k) => displayLevel(levels.get(k) ?? 0)));
      // The range creeps inwards, so it keeps up with a leader that gets louder or quieter.
      low = Math.min(level, low + 0.002);
      high = Math.max(level, high - 0.002);
      activity = high - low > 0.02 ? (level - low) / (high - low) : 0.5;
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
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

  <ul class="rack" bind:this={rack}>
    {#each ready as voice (voice.id)}
      {@render module(voice.id, voice.name, voice.kind)}
    {/each}
    {#if leaders.length}
      <!-- The dot pulses with the sound being followed. -->
      <li
        class={['module', 'follow', { on: following, leading: following && activity > 0 }]}
        style="--lead: var(--cat-{leaderCategory ?? catalogue.category}); --activity: {Math.round(activity * 100)}%"
      >
        <div class="face">
          <span class="channel-name" title="Follow {leaderNames}">
            <span class="dot" aria-hidden="true"></span>
            <span class="channel-label">Follow {leaderNames}</span>
          </span>
          <button
            class={['switch', { active: following }]}
            role="switch"
            aria-checked={following}
            aria-label="{label}: follow {leaderNames}"
            onclick={() => player.setFollow(group.id, !following)}
          >
            {following ? 'On' : 'Off'}
          </button>
        </div>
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
  {const setting = $derived(group.channels[id] ?? 'off')}
  {const on = $derived(isOn(setting))}
  <li
    class={[
      'module',
      kind,
      { on, sounding: player.active.has(key), soloed, hushed: player.solo.length > 0 && !soloed },
    ]}
    data-voice={id}
  >
    <div class="face">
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
        <button
          class={['switch', { active: on }]}
          aria-expanded={expanded === id}
          aria-label="{label} {name}, {FREQUENCY_LABELS[setting]}"
          onclick={() => openOptions(id, on)}
        >
          {FREQUENCY_SHORT[setting]}
        </button>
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
    </div>
    {#if kind === 'call' && expanded === id}
      <div
        class="options"
        role="radiogroup"
        aria-label="How often: {label} {name}"
        tabindex="-1"
        onkeydown={closeOptions}
        onpointerenter={() => clearTimeout(timer)}
        onpointerleave={() => collapseLater()}
        onfocusin={() => clearTimeout(timer)}
        onfocusout={() => collapseLater()}
      >
        {#each FREQUENCIES as f (f)}
          <button
            role="radio"
            aria-checked={setting === f}
            aria-label={FREQUENCY_LABELS[f]}
            class={{ active: setting === f }}
            onclick={() => pick(id, f)}
          >
            {FREQUENCY_SHORT[f]}
          </button>
        {/each}
      </div>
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
  /* Room for the tails of g, p and y, without making the card taller. */
  .category,
  .name {
    margin-bottom: -0.2em;
    padding-bottom: 0.2em;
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
  /* Name on the left, one switch on the right, for every kind of module. */
  .module {
    position: relative;
  }
  .face {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2.6rem;
    gap: 1px;
    height: 100%;
    border-radius: 0.4rem;
    overflow: hidden;
    background: var(--surface-1);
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
  /* Laid over the module and the one beside it, right-aligned to the switch. */
  .options {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 2;
    height: 100%;
    min-width: 100%;
    display: grid;
    grid-template-columns: repeat(4, minmax(2.6rem, 1fr));
    gap: 1px;
    border-radius: 0.4rem;
    overflow: hidden;
    background: var(--border);
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.3);
    animation: open 0.12s ease-out;
  }
  @keyframes open {
    from {
      opacity: 0;
      transform: scaleX(0.6);
      transform-origin: right;
    }
  }
  /* Off is picked but not lit, so blue always means something is on. */
  .options button[aria-checked='true']:first-child {
    background: color-mix(in srgb, var(--text-primary) 22%, var(--surface-3));
    color: var(--text-primary);
  }
  .module .channel-name {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    padding: 0 0.4rem;
    background: transparent;
    font-size: 0.85rem;
    line-height: 1.4;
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
  .follow .channel-name {
    font-size: 0.75rem;
  }
  .follow.on .dot {
    background: color-mix(in srgb, var(--lead) 45%, var(--surface-3));
  }
  /* Brighter as the sound it follows swells. */
  .follow.leading .dot {
    background: color-mix(in srgb, var(--lead) calc(25% + var(--activity) * 0.75), var(--surface-3));
    transition-duration: 0.05s;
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
    .options {
      animation: none;
    }
  }
</style>
