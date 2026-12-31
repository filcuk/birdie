<script module lang="ts">
  /** Row height of the grid the cards sit in (GroupList), and the gap below a card, in pixels. */
  export const UNIT = 4;
  const GAP = 8;
  /** Grid rows a card of this height spans, so cards pack into columns without lining up. */
  export const rowSpan = (height: number) => Math.ceil((height + GAP) / UNIT);
</script>

<script lang="ts">
  // One group in the mix: a single volume, and a module per voice (channel). Modules
  // slot into a grid like devices in a rack, each one unit high with a single switch.
  // Pressing a call's switch slides its settings out to fill its slot for a moment; if it was
  // off, that also brings back its last setting. With a mouse, pointing at the switch
  // opens them too, without changing anything, and they close soon after it leaves.
  import { cubicOut } from 'svelte/easing';
  import { CATEGORIES, GROUPS_BY_ID, VOICES_BY_ID } from '../data/catalogue';
  import {
    allSoloed,
    BED_ON,
    FREQUENCIES,
    FREQUENCY_LABELS,
    FREQUENCY_SHORT,
    follows,
    groupKeys,
    groupLeaders,
    isOn,
    voiceKey,
    type Frequency,
    type GroupState,
  } from '../state/mix';
  import LevelSlider from './LevelSlider.svelte';
  import MakingIcon, { MAKING_TEXT } from './MakingIcon.svelte';
  import MuteButton from './MuteButton.svelte';
  import { MAKING } from '../data/sounds';
  import { player } from '../state/player.svelte';
  import { displayLevel, NEW_SWING, swingStep } from './visualiser';

  /** `height` is bound by GroupList, so Manage can keep each card's shape; it also places the card (`column`, `row`). */
  let {
    group,
    height = $bindable(),
    column,
    row,
  }: { group: GroupState; height?: number; column?: number; row?: string } = $props();

  /** How long the settings stay open when left alone, and after one is picked. */
  const COLLAPSE_MS = 3000;
  const PICKED_MS = 700;
  /** With a mouse, pointing at a call's switch opens its settings; they close this soon after it leaves. */
  const HOVER_MS = 300;

  const catalogue = $derived(GROUPS_BY_ID.get(group.group)!);
  const category = $derived(CATEGORIES.find((c) => c.id === catalogue.category)!);
  const label = $derived(player.labels.get(group.id) ?? catalogue.name);
  const showCategory = $derived(catalogue.name !== category.name);
  const ready = $derived(catalogue.voices.filter((v) => player.canPlay(v.id)));
  const keys = $derived(ready.map((v) => voiceKey(group.id, v.id)));
  const leaders = $derived(groupLeaders(player.groups, group));
  const leaderNames = $derived(leaders.map((l) => player.keyLabel(l.key, l.voice)).join(', '));
  const leaderCategory = $derived(leaders.length ? VOICES_BY_ID.get(leaders[0].voice)?.category : undefined);
  const following = $derived(follows(group));
  /** Leaves follow a gust; animals react to rain or someone walking past. */
  const verb = $derived(['birds', 'frogs'].includes(category.id) ? 'React to' : 'Follow');
  /** What pressing the card's name isolates: every voice switched on, as the group's name on the Timeline. */
  const onKeys = $derived(groupKeys(player.groups, group.id));
  const groupSoloed = $derived(allSoloed(player.solo, onKeys));

  /** The call whose settings are open. */
  let expanded: string | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The call just set: its switch turns up under the mouse as the settings close, which must not open them again. */
  let picked: string | null = null;
  let rack: HTMLUListElement;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  /** Out of the switch, which is 2.6rem wide, and back into it. */
  const slide = (_: Element) => ({
    duration: reduceMotion.matches ? 0 : 160,
    easing: cubicOut,
    css: (_t: number, u: number) => `clip-path: inset(0 0 0 calc((100% - 2.6rem) * ${u}))`,
  });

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

  /** Shows the settings without changing anything; only a press brings back an off call. */
  function hoverOptions(e: PointerEvent, id: string) {
    if (e.pointerType !== 'mouse' || picked === id) return;
    clearTimeout(timer);
    expanded = id;
  }

  function leaveModule(e: PointerEvent, id: string) {
    picked = null;
    if (e.pointerType === 'mouse' && expanded === id) collapseLater(HOVER_MS);
  }

  function pick(id: string, f: Frequency) {
    player.setChannel(group.id, id, f);
    picked = id;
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
    let swing = NEW_SWING;
    let frame = 0;
    let last = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (t - last < 50) return;
      last = t;
      const levels = player.engine.levels();
      const level = Math.max(...keys.map((k) => displayLevel(levels.get(k) ?? 0)));
      ({ swing, activity } = swingStep(swing, level));
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });
</script>

<li
  class={['group', { active: player.isGroupActive(group.id), soloed: groupSoloed }]}
  style:--cat="var(--cat-{catalogue.category})"
  style:grid-column={column}
  style:grid-row={row ?? `span ${rowSpan(height ?? 0)}`}
  bind:offsetHeight={height}
>
  <div class="head">
    <span class="swatch" aria-hidden="true"></span>
    <!-- Pressing the name plays only this group, like its name on the Timeline. -->
    <button
      class="names"
      disabled={!onKeys.length}
      aria-pressed={groupSoloed}
      aria-label="Play only {label}"
      title={onKeys.length ? `Play only ${label}` : `${label}: nothing switched on`}
      onclick={() => player.toggleGroupSolo(group.id)}
    >
      {#if showCategory}<span class="category">{category.name}</span>{/if}
      <span class="name">{label}</span>
    </button>
    <LevelSlider
      value={group.level}
      label="Volume for {label}"
      muted={group.muted}
      read={() => [player.engine.peakOf(keys)]}
      onchange={(value) => player.setLevel(group.id, value)}
    />
    <MuteButton small muted={group.muted ?? false} {label} onclick={() => player.toggleGroupMuted(group)} />
  </div>

  <ul class="rack" bind:this={rack}>
    {#each ready as voice (voice.id)}
      {@render module(voice.id, voice.name, voice.kind)}
    {/each}
    {#if leaders.length}
      <!-- The dot pulses with the sound being followed. -->
      <li
        class={['module', 'follow', { on: following, leading: following && activity > 0 }]}
        data-follow={group.id}
        style="--lead: var(--cat-{leaderCategory ?? catalogue.category}); --activity: {Math.round(activity * 100)}%"
      >
        <div class="face">
          <span class="channel-name" title="{verb} {leaderNames}">
            <span class="dot" aria-hidden="true"></span>
            <span class="channel-label">{verb} {leaderNames}</span>
          </span>
          <button
            class={['switch', { active: following }]}
            role="switch"
            aria-checked={following}
            aria-label="{label}: {verb.toLowerCase()} {leaderNames}"
            onclick={() => player.setFollow(group.id, !following)}
          >
            {following ? 'On' : 'Off'}
          </button>
        </div>
      </li>
    {/if}
  </ul>
</li>

{#snippet module(id: string, name: string, kind: 'bed' | 'call')}
  {const key = $derived(voiceKey(group.id, id))}
  {const soloed = $derived(player.solo.includes(key))}
  {const setting = $derived(group.channels[id] ?? 'off')}
  {const on = $derived(isOn(setting))}
  {const making = $derived(MAKING.get(id))}
  <li
    class={[
      'module',
      kind,
      { on, sounding: player.active.has(key), soloed, hushed: player.solo.length > 0 && !soloed },
    ]}
    data-voice={id}
    data-key={key}
    onpointerleave={kind === 'call' ? (e) => leaveModule(e, id) : undefined}
  >
    <div class="face">
      <!-- Pressing the name plays only this voice, plus any others picked the same way. -->
      <button
        class="channel-name"
        disabled={!on}
        aria-pressed={soloed}
        aria-label="Play only {label} {name}{making ? ` (${MAKING_TEXT[making].toLowerCase()})` : ''}"
        title="Play only {name}"
        onclick={() => player.toggleSolo(key)}
      >
        <span class="dot" aria-hidden="true"></span>
        <span class="channel-label">{name}</span>
        <!-- Part of the name button, so pointing at it or pressing it works as on the name. -->
        {#if making}<MakingIcon kind={making} hidden />{/if}
      </button>
      {#if kind === 'call'}
        <button
          class={['switch', { active: on }]}
          aria-expanded={expanded === id}
          aria-label="{label} {name}, {FREQUENCY_LABELS[setting]}"
          onpointerenter={(e) => hoverOptions(e, id)}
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
        transition:slide
        role="radiogroup"
        aria-label="How often: {label} {name}"
        tabindex="-1"
        onkeydown={closeOptions}
        onpointerenter={() => clearTimeout(timer)}
        onpointerleave={(e) => e.pointerType !== 'mouse' && collapseLater()}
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
    padding: calc(0.4rem - 1px) calc(0.5rem - 1px) calc(0.5rem - 1px);
    /* A module in a rack, with the edges and shadow of the keys (LampKey). */
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --sunk: 0.16;
    border: 1px solid var(--edge);
    border-radius: 0.6rem;
    background: var(--surface-2);
    display: grid;
    gap: 0.35rem;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  @media (prefers-color-scheme: dark) {
    .group {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.1;
      --sunk: 0.5;
    }
  }
  @media (pointer: fine) {
    .group {
      --control: 1.75rem;
    }
  }
  /* Ringed while the whole group plays alone (pressing its name). */
  .group.soloed {
    outline: 2px solid var(--text-primary);
    outline-offset: 2px;
  }
  /* Fixed columns, so the sliders line up from card to card. */
  .head {
    display: grid;
    grid-template-columns: 0.4rem 6.25rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
  }
  /* Lamps: the swatch and the dots are lenses that light up like small bulbs. --tint is how
     much of the colour shows, --lit how bright the hot spot and glow are; both fade. */
  @property --tint {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  @property --lit {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  .swatch,
  .dot {
    --lamp: var(--cat);
    --c: color-mix(in srgb, var(--lamp) var(--tint), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(12% + var(--lit) * 0.7), var(--c));
    --rim: color-mix(in srgb, var(--c), #000 25%);
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.2),
      0 0 0.45rem color-mix(in srgb, var(--lamp) var(--lit), transparent);
    transition:
      --tint 0.25s ease-out,
      --lit 0.25s ease-out;
  }
  /* A bar, so its hot spot is a soft streak down the middle. */
  .swatch {
    --tint: 45%;
    height: 1.7rem;
    border-radius: 0.2rem;
    background: radial-gradient(ellipse at 45% 40%, var(--hot) 0 10%, var(--c) 55%, var(--rim) 100%);
  }
  .group.active .swatch {
    --tint: 100%;
    --lit: 100%;
    transition-duration: 0.05s;
  }
  .names {
    display: grid;
    min-width: 0;
    margin: -0.15rem -0.3rem;
    padding: 0.15rem 0.3rem;
    border: none;
    border-radius: 0.3rem;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    line-height: 1.15;
    text-align: left;
    /* No film: pointing at it rings the card faintly instead, as playing it alone does in full. */
    --state: 0% !important;
  }
  .names:disabled {
    cursor: default;
  }
  .names:focus-visible {
    outline: 2px solid var(--accent);
  }
  @media (hover: hover) {
    .group:not(.soloed):has(.names:enabled:hover) {
      outline: 2px solid color-mix(in srgb, var(--text-primary) 35%, transparent);
      outline-offset: 2px;
    }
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
  /* Centred on its capitals rather than on the font's line box, which sits it low in some
     fonts; the padding gives back room for the tails of g and y. */
  .channel-label {
    text-box: trim-both cap alphabetic;
    padding-block: 0.3em;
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
  /* Each voice is let into the module: a shadow under its top edge, light on its lower one. */
  .face::after,
  .options::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 0.4rem;
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.6)),
      inset 0 1px 2px rgb(0 0 0 / var(--sunk)),
      0 1px 0 rgb(255 255 255 / var(--top));
    pointer-events: none;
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
    --shade: #000;
    font-weight: 600;
  }
  /* A round notch in the left edge of a switch that opens settings, on the side they open to. */
  .switch[aria-expanded] {
    position: relative;
  }
  .switch[aria-expanded]::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 0;
    width: 0.3rem;
    height: 0.6rem;
    border-radius: 0 0.3rem 0.3rem 0;
    background: var(--surface-1);
    translate: 0 -50%;
  }
  /* Fills the slot of its module, under the same rim, sliding out of the switch and back (`slide`). */
  .options {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1px;
    border-radius: 0.4rem;
    overflow: hidden;
    background: var(--surface-1);
  }
  /* Blank while they cover it, or its colour shows through along their rounded edge. */
  .module:has(.options) .switch {
    background-color: transparent;
    color: transparent;
  }
  .module:has(.options) .switch::before {
    content: none;
  }
  .options button:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: -3px;
  }
  /* Off is picked but not lit, so the accent always means something is on. */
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
  /* Quiet beside the name: it says how the sound is made, it is not a control. */
  .channel-name :global(.making) {
    --making-size: 0.72rem;
    opacity: 0.55;
  }
  /* Inverted rather than in the accent, so it does not run into the switches. */
  .module.soloed .channel-name {
    background: var(--text-primary);
    color: var(--surface-1);
    font-weight: 600;
  }
  .module.hushed .channel-name {
    opacity: 0.7;
  }
  .dot {
    flex: none;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    background: radial-gradient(circle at 42% 38%, var(--hot) 0 18%, var(--c) 58%, var(--rim) 100%);
  }
  .on .dot {
    --tint: 45%;
  }
  .sounding .dot {
    --tint: 100%;
    --lit: 100%;
    transition-duration: 0.05s;
  }
  .follow .channel-name {
    font-size: 0.75rem;
  }
  .follow .dot {
    --lamp: var(--lead);
  }
  /* Brighter as the sound it follows swells. */
  .follow.leading .dot {
    --tint: calc(30% + var(--activity) * 0.7);
    --lit: calc(var(--activity) * 0.85);
    transition-duration: 0.08s;
  }
  @media (prefers-reduced-motion: reduce) {
    .swatch,
    .dot {
      transition: none;
    }
  }
</style>
