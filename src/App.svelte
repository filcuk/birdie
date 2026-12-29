<script lang="ts">
  import { LockTest, LOOKAHEAD_SECONDS, type LogEvent, type Route } from './locktest/player';
  import { PASS_SECONDS, summarize, type Heartbeat } from './locktest/report';

  interface Session {
    route: Route;
    startedAt: number;
    userAgent: string;
    beats: Heartbeat[];
    events: LogEvent[];
  }

  const STORAGE_KEY = 'birdie.locktest';
  const MAX_ENTRIES = 5000;

  function load(): Session | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }

  let route: Route = $state('element');
  let test: LockTest | null = null;
  let session: Session | null = $state(load());
  let running = $state(false);
  let paused = $state(false);
  let error = $state('');
  let copied = $state(false);

  const summary = $derived(session ? summarize(session.beats) : null);

  function sync() {
    if (!test || !session) return;
    session = {
      ...session,
      beats: test.beats.slice(-MAX_ENTRIES),
      events: test.events.slice(-MAX_ENTRIES),
    };
    running = test.running;
    paused = test.paused;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Storage full or blocked: the on-screen figures still work.
    }
  }

  async function start() {
    error = '';
    copied = false;
    session = {
      route,
      startedAt: Date.now(),
      userAgent: navigator.userAgent,
      beats: [],
      events: [],
    };
    test = new LockTest(route, sync);
    try {
      await test.start();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      test.stop();
    }
  }

  function stop() {
    test?.stop();
  }

  function togglePause() {
    if (!test) return;
    void (test.paused ? test.resume() : test.pause());
  }

  async function copyReport() {
    if (!session || !summary) return;
    const text = JSON.stringify({ summary, ...session }, null, 1);
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      error = 'Clipboard not available';
    }
  }

  const time = (ms: number) => new Date(ms).toLocaleTimeString();
  const mins = (s: number) => `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
</script>

<main>
  <h1>Birdie: lock-screen test</h1>
  <p>
    Plays generated noise with synthetic chirps queued {LOOKAHEAD_SECONDS}s ahead. Start it, lock the
    phone for at least {PASS_SECONDS / 60} minutes, then unlock and check the result. Run once per
    output route.
  </p>

  <fieldset disabled={running}>
    <legend>Output route</legend>
    <label><input type="radio" bind:group={route} value="element" /> Through an audio element</label>
    <label><input type="radio" bind:group={route} value="direct" /> Direct to output</label>
  </fieldset>

  <div class="buttons">
    {#if running}
      <button onclick={togglePause}>{paused ? 'Resume' : 'Pause'}</button>
      <button onclick={stop}>Stop</button>
    {:else}
      <button onclick={start}>Start</button>
    {/if}
    {#if session && !running}
      <button onclick={copyReport}>{copied ? 'Copied' : 'Copy report'}</button>
    {/if}
  </div>

  {#if error}<p class="error">{error}</p>{/if}

  {#if session && summary}
    <h2>
      {running ? 'Current' : 'Last'} session: {session.route === 'element' ? 'audio element' : 'direct'}
    </h2>
    <p class="verdict {summary.verdict.replace(' ', '-')}">Result: {summary.verdict}</p>
    <dl>
      <dt>Started</dt><dd>{time(session.startedAt)}</dd>
      <dt>Playing time</dt><dd>{mins(summary.wallSeconds)}</dd>
      <dt>Screen off / hidden</dt><dd>{mins(summary.hiddenSeconds)}</dd>
      <dt>Audio clock behind</dt><dd>{summary.driftSeconds.toFixed(1)}s</dd>
      <dt>Lowest call queue</dt><dd>{summary.minLeadSeconds.toFixed(1)}s</dd>
      <dt>Longest timer gap</dt><dd>{summary.maxGapSeconds.toFixed(1)}s</dd>
      <dt>Beats not running</dt><dd>{summary.notRunningBeats} of {summary.beats}</dd>
    </dl>

    <h2>Events</h2>
    <ol class="events">
      {#each session.events.toReversed() as e, i (session.events.length - i)}
        <li><time>{time(e.wall)}</time> {e.text}</li>
      {/each}
    </ol>
  {/if}
</main>

<style>
  :global(body) {
    font-family: system-ui, sans-serif;
    margin: 0;
    line-height: 1.4;
  }
  main {
    max-width: 36rem;
    margin: 0 auto;
    padding: 1rem;
  }
  fieldset label {
    display: block;
    padding: 0.4rem 0;
  }
  .buttons {
    display: flex;
    gap: 0.5rem;
    margin: 1rem 0;
  }
  button {
    font-size: 1.1rem;
    padding: 0.7rem 1.2rem;
  }
  .error,
  .fail {
    color: #c0392b;
  }
  .pass {
    color: #1e8449;
  }
  .verdict {
    font-weight: bold;
    font-size: 1.2rem;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.2rem 1rem;
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .events {
    padding-left: 0;
    list-style: none;
    font-size: 0.9rem;
  }
  time {
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
</style>
