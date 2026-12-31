<script lang="ts">
  import About from './components/About.svelte';
  import GroupList from './components/GroupList.svelte';
  import InstallHint from './components/InstallHint.svelte';
  import LampKey from './components/LampKey.svelte';
  import LevelSlider from './components/LevelSlider.svelte';
  import ModePicker from './components/ModePicker.svelte';
  import Timeline from './components/Timeline.svelte';
  import MuteButton from './components/MuteButton.svelte';
  import PlayButton from './components/PlayButton.svelte';
  import PopOut from './components/PopOut.svelte';
  import Visualiser from './components/Visualiser.svelte';
  import VoicePicker from './components/VoicePicker.svelte';
  import { CATEGORIES } from './data/catalogue';
  import { groupOfKey, soloParts, voiceOfKey } from './state/mix';
  import { player } from './state/player.svelte';

  let picking = $state(false);
  let showAbout = $state(false);
  /** Width of the page without its scrollbar, so the playback panel lines up with it. */
  let pageWidth = $state(0);

  /** What is playing alone, naming whole categories rather than each of their voices. */
  const soloNames = $derived.by(() => {
    const { categories, groups, keys } = soloParts(player.groups, player.solo);
    const byGroup = new Map<string, string[]>();
    for (const key of keys) byGroup.set(groupOfKey(key), [...(byGroup.get(groupOfKey(key)) ?? []), key]);
    return [
      ...CATEGORIES.filter((c) => categories.includes(c.id)).map((c) => c.name),
      ...groups.map((id) => player.labels.get(id) ?? id),
      ...[...byGroup].map(([group, of]) => {
        const label = player.labels.get(group);
        // Voices of one group share its name: "Rain · Light rain, Rain on leaves".
        if (!label || of.length < 2) return of.map((key) => player.keyLabel(key, voiceOfKey(key))).join(', ');
        return `${label} · ${of.map((key) => player.voiceName(voiceOfKey(key))).join(', ')}`;
      }),
    ].join(', ');
  });
</script>

<!-- Focused at the start, so Page Down, Space and the arrow keys scroll it as they would the document. -->
<div class="page" tabindex="-1" bind:clientWidth={pageWidth} {@attach (page) => page.focus({ preventScroll: true })}>
  <main>
    <header>
      <div class="title">
        <h1><img src="./icon.svg" alt="" width="28" height="28" />Birdie</h1>
        {#if __APP_VERSION__}<span class="version" title="Version {__APP_VERSION__.replace(/^v/, '')}">{__APP_VERSION__}</span>{/if}
      </div>
      <LampKey small label onclick={() => (showAbout = true)}>About</LampKey>
    </header>

    <InstallHint />

    <ModePicker />

    <Visualiser />

    <section class="mix">
      <GroupList onadd={() => (picking = true)} />
    </section>

    <Timeline />

    <VoicePicker bind:open={picking} />
    <About bind:open={showAbout} />
  </main>
</div>

<!-- At the foot of the screen, within thumb reach. It grows upwards, so nothing on the
     page moves under the finger while voices are picked. A row below the scrolling page
     rather than fixed over it: Firefox on Android can lose a fixed panel when the page
     gets shorter while scrolled to its end (bugzilla.mozilla.org/show_bug.cgi?id=1673454). -->
<section class="playback" aria-label="Playback" style:--page="{pageWidth}px">
  <div class="panel">
    {#if player.error}<p class="error" role="alert">{player.error}</p>{/if}
    {#if player.notice}<p class="note" role="status">{player.notice}</p>{/if}
    {#if player.autoPaused}<p class="note">Paused: no sounds switched on. Add or switch on a sound to carry on.</p>{/if}
    {#if player.solo.length}
      <div class="solo" role="status">
        <span class="solo-names">
          Only {soloNames}
        </span>
        <button onclick={() => player.clearSolo()}>Play all</button>
      </div>
    {/if}
    <div class="controls">
      <PlayButton />
      <LevelSlider
        value={player.master}
        label="Volume"
        muted={player.muted}
        bars={2}
        zones
        read={() => player.engine.peaks()}
        onchange={(value) => player.setMaster(value)}
      />
      <MuteButton muted={player.muted} label="everything" onclick={() => player.toggleMuted()} />
      <PopOut />
    </div>
  </div>
</section>

<style>
  /* Kalam by Indian Type Foundry (SIL Open Font License, public/licences/kalam.txt), Latin
     only (see DEVELOPMENT.md). */
  @font-face {
    font-family: 'Kalam';
    src: url('./assets/fonts/kalam.woff2') format('woff2');
    font-weight: 400;
    font-display: swap;
  }
  /* Caveat by Impallari Type (SIL Open Font License, public/licences/caveat.txt), for the Cyrillic letters
     Kalam does not have; fetched only when a name uses them. */
  @font-face {
    font-family: 'Caveat';
    src: url('./assets/fonts/caveat-cyrillic.woff2') format('woff2');
    font-weight: 400 700;
    font-display: swap;
    size-adjust: 130%;
    unicode-range: U+0400-045F, U+0490-0491, U+04B0-04B1;
  }
  /* Barlow Condensed by Jeremy Tribby (SIL Open Font License, public/licences/barlow.txt), Latin only. */
  @font-face {
    font-family: 'Barlow Condensed';
    src: url('./assets/fonts/barlow-condensed-regular.woff2') format('woff2');
    font-weight: 400;
    font-display: swap;
  }
  @font-face {
    font-family: 'Barlow Condensed';
    src: url('./assets/fonts/barlow-condensed-semibold.woff2') format('woff2');
    font-weight: 600 700;
    font-display: swap;
  }
  /* Its less condensed sister, for the small lettering on the spines. */
  @font-face {
    font-family: 'Barlow Semi Condensed';
    src: url('./assets/fonts/barlow-semi-condensed-semibold.woff2') format('woff2');
    font-weight: 600;
    font-display: swap;
  }
  :global(:root) {
    color-scheme: light;
    /* Lettering on cassettes: the narrow print of a bought tape, and the handwriting on one's own.
       Both are shipped, so they are the same everywhere; the rest are for letters they lack. */
    --font-print: 'Barlow Condensed', 'Bahnschrift SemiCondensed', 'Bahnschrift', 'DIN Condensed', 'DIN Alternate', 'Roboto Condensed', 'sans-serif-condensed', 'Arial Narrow', sans-serif;
    --font-print-spine: 'Barlow Semi Condensed', var(--font-print);
    --font-hand: 'Kalam', 'Caveat', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', 'Comic Neue', cursive;
    --surface-1: #ffffff;
    --surface-2: #f4f4f2;
    --surface-3: #e6e6e3;
    --border: #d4d4d0;
    --text-primary: #191919;
    --text-secondary: #666666;
    /* The logo's teal; kept apart from the category colours (water and wind are the nearest). */
    --accent: #2c6e7f;
    /* The accent as a light on a key (LampKey). */
    --accent-light: #1f87a0;
    --on-accent: #ffffff;
    /* Category colours, checked as a set with the dataviz palette validator. */
    --cat-wind: #77849a;
    --cat-trees: #008a17;
    --cat-water: #257de0;
    --cat-birds: #f47230;
    --cat-frogs: #6a4ce2;
    --cat-insects: #f2a600;
    --cat-human: #ee7fac;
    /* Meter zones, the same in light and dark. */
    --good: #0aac23;
    --warning: #fbb315;
    --critical: #dc3c3d;
  }
  @media (prefers-color-scheme: dark) {
    :global(:root) {
      color-scheme: dark;
      --surface-1: #191919;
      --surface-2: #232323;
      --surface-3: #303030;
      --border: #3a3a3a;
      --text-primary: #efefef;
      --text-secondary: #9c9c9c;
      --accent: #327f91;
      --accent-light: #4fb3cb;
      --on-accent: #ffffff;
      --cat-wind: #8693ab;
      --cat-trees: #0aac23;
      --cat-water: #338ced;
      --cat-birds: #e76624;
      --cat-frogs: #9887ef;
      --cat-insects: #d28e05;
      --cat-human: #e24d8b;
    }
  }
  /* The screen: the page, which scrolls, and the playback panel below it. */
  :global(#app) {
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
  }
  .page {
    /* Holds what is placed absolutely in it, so that scrolls along. */
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    outline: none;
  }
  :global(body) {
    margin: 0;
    font-family: system-ui, sans-serif;
    line-height: 1.4;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  :global(button) {
    font: inherit;
    cursor: pointer;
  }
  /* Hover and press, shared by every button: a film of its own text colour over whatever
     background it has (hence !important). Nothing grows or shrinks. A component can set
     --shade (the film's colour; black on filled buttons, so white text stays readable) or
     --state (0% for no film). */
  @property --state {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  :global(:where(button)) {
    --film: color-mix(in srgb, var(--shade, currentColor) var(--state), transparent);
    background-image: linear-gradient(var(--film), var(--film)) !important;
    transition: --state 0.12s ease-out;
  }
  /* Not on touch screens, where the last button tapped would stay lit. */
  @media (hover: hover) {
    :global(:where(button:enabled:hover)) {
      --state: 10%;
    }
  }
  :global(:where(button:enabled:active)) {
    --state: 20%;
  }
  @media (prefers-reduced-motion: reduce) {
    :global(:where(button)) {
      transition: none;
    }
  }
  /* Every modal dims and softly blurs the page behind it. */
  :global(dialog::backdrop) {
    background: rgb(0 0 0 / 0.35);
    backdrop-filter: blur(4px);
  }
  /* Lucide icons, sized with the text of the control they sit in. */
  :global(.lucide-icon) {
    flex: none;
    width: 1.15em;
    height: 1.15em;
  }
  :global(.visually-hidden) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  main > :global(*) {
    min-width: 0;
  }
  main {
    max-width: 36rem;
    margin: 0 auto;
    padding: calc(0.5rem + env(safe-area-inset-top)) 1rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  /* The margin is on the header rather than the title, so About is centred on the title. */
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 0.5rem;
  }
  /* A maker's badge: a small plate let into the page, printed like the cassettes. */
  h1 {
    --plate: var(--surface-3);
    --sunk: 0.3;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem 0.6rem 0.25rem 0.45rem;
    border-radius: 0.4rem;
    background: var(--plate);
    box-shadow: inset 0 1px 2px rgb(0 0 0 / var(--sunk));
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-size: 1.2rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  @media (prefers-color-scheme: dark) {
    h1 {
      --plate: color-mix(in srgb, var(--surface-1), #000 40%);
      --sunk: 0.8;
      box-shadow:
        inset 0 1px 2px rgb(0 0 0 / var(--sunk)),
        0 1px 0 rgb(255 255 255 / 0.12);
    }
  }
  h1 img {
    display: block;
  }
  .title {
    display: flex;
    align-items: center;
  }
  /* A small metal plate, riveted on askew over the end of the badge, with the version stamped in. */
  .version {
    --rivet: radial-gradient(circle at 40% 35%, #fff 0 12%, #8d9297 45%, #4c5054 75%, transparent 80%);
    margin-left: -0.3rem;
    padding: 0.2rem 0.65rem;
    rotate: -8deg;
    border-radius: 0.2rem;
    background:
      var(--rivet) 0.2rem 50% / 0.25rem 0.25rem no-repeat,
      var(--rivet) calc(100% - 0.2rem) 50% / 0.25rem 0.25rem no-repeat,
      linear-gradient(100deg, #b4b9be, #e9ecee 28%, #bfc4c8 50%, #dde0e3 70%, #a4a9ae);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.8),
      inset 0 -1px 0 rgb(0 0 0 / 0.3),
      0 1px 3px rgb(0 0 0 / 0.45);
    color: #2b2f33;
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.04em;
    white-space: nowrap;
    text-shadow: 0 1px 0 rgb(255 255 255 / 0.7);
  }
  @media (prefers-color-scheme: dark) {
    .version {
      background:
        var(--rivet) 0.2rem 50% / 0.25rem 0.25rem no-repeat,
        var(--rivet) calc(100% - 0.2rem) 50% / 0.25rem 0.25rem no-repeat,
        linear-gradient(100deg, #878c91, #bcc0c4 28%, #92979c 50%, #aeb3b7 70%, #7b8085);
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.45),
        inset 0 -1px 0 rgb(0 0 0 / 0.4),
        0 1px 3px rgb(0 0 0 / 0.7);
      color: #17191b;
      text-shadow: 0 1px 0 rgb(255 255 255 / 0.35);
    }
  }
  .playback {
    position: relative;
    flex: none;
    /* The width of the page's scrollbar, if it takes any. */
    padding-right: calc(100% - var(--page));
    /* Above the cards, the chart's readout and a card being dragged. */
    z-index: 3;
    background: var(--surface-1);
    border-top: 1px solid var(--border);
    box-shadow: 0 -2px 8px rgb(0 0 0 / 0.12);
  }
  /* Lined up with the page above it. */
  .panel {
    box-sizing: border-box;
    max-width: 36rem;
    margin: 0 auto;
    padding: 0.5rem 1rem calc(0.5rem + env(safe-area-inset-bottom));
    display: grid;
    gap: 0.5rem;
  }
  .controls {
    --control: 2.75rem;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    /* Mute, and Pop out where the browser has it. */
    grid-auto-columns: auto;
    grid-auto-flow: column;
    align-items: center;
    gap: 0.75rem;
  }
  .solo {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--border);
  }
  .solo-names {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 0.9rem;
  }
  /* Inverted like the names that are playing alone (GroupCard). */
  .solo button {
    flex: none;
    min-height: 2.75rem;
    padding: 0 1rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--text-primary);
    color: var(--surface-1);
    font-weight: 600;
  }
  .error {
    margin: 0;
    color: #c0392b;
  }
  .note {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  .mix {
    display: grid;
    gap: 0.5rem;
  }
  /* Tablets and desktops: room for several columns of cards. */
  @media (min-width: 48rem) {
    main,
    .panel {
      max-width: 72rem;
    }
  }
</style>
