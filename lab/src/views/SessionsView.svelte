<script lang="ts">
  import { MODES, MODES_BY_ID } from '../../../src/data/modes';
  import { unpackComposition } from '../../../src/state/composition-file';
  import { engineVoices, modeGroups } from '../../../src/state/mix';
  import SessionTimeline from '../components/session/SessionTimeline.svelte';
  import { formatTime } from '../lib/dsp';
  import { lab } from '../lib/lab.svelte';
  import { analyse, parseComposition, recordedFiles, scoreOf, simulate, type Composition } from '../lib/orchestra';
  import { clipBuffer, sessionPlayer } from '../lib/session.svelte';

  /**
   * How the calls of a whole mode fall in time, and whether that sounds like a real place: a
   * mode played out with the app's scheduler, or a composition downloaded from the app.
   */
  const data = $derived(lab.data!);
  let choice = $state(`mode:${MODES[0].id}`);
  let minutes = $state(10);
  let seed = $state(1);
  let local = $state.raw<{ name: string; session: Composition } | null>(null);
  let problem = $state('');
  let clipSeconds = $state.raw<Record<string, number[]>>({});
  let measuring = $state(false);

  const mode = $derived(choice.startsWith('mode:') ? MODES_BY_ID.get(choice.slice(5)) : undefined);
  const groups = $derived(mode ? modeGroups(mode) : []);
  const recordedVoices = $derived([...new Set(engineVoices(groups).map((v) => v.sound))].filter((s) => recordedFiles(s).length));
  const missing = $derived(recordedVoices.filter((s) => !clipSeconds[s]));

  // Clip lengths shape bouts, so the clips of a mode are decoded before it is played out.
  $effect(() => {
    if (!missing.length) return;
    measuring = true;
    const sounds = missing;
    void Promise.all(
      sounds.map(async (s) => [s, await Promise.all(recordedFiles(s).map(async (f) => (await clipBuffer(f))?.duration ?? 2))] as const),
    )
      .then((pairs) => (clipSeconds = { ...clipSeconds, ...Object.fromEntries(pairs) }))
      .catch(() => (problem = 'Some clips could not be loaded.'))
      .finally(() => (measuring = false));
  });

  const session = $derived.by((): Composition | null => {
    if (mode) return missing.length ? null : simulate(groups, { minutes, seed, clipSeconds, mixName: mode.name });
    if (choice === 'local') return local?.session ?? null;
    const file = data.compositions.find((c) => `file:${c.name}` === choice);
    return file ? parseComposition(file.text) : null;
  });
  const orchestra = $derived(session ? analyse(session) : null);
  /** Whether all of it can be played, or only its calls. */
  const score = $derived(session && scoreOf(session));
  const mine = $derived(session !== null && sessionPlayer.session === session);

  async function open(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const text = await unpackComposition(file);
    const parsed = text === null ? null : parseComposition(text);
    if (!parsed) return (problem = `${file.name} is not a composition from the app.`);
    problem = '';
    local = { name: file.name, session: parsed };
    choice = 'local';
  }

  const calls = (n: number) => `${n} ${n === 1 ? 'call' : 'calls'}`;
  const percent = (x: number) => `${Math.round(x * 100)} %`;
  const secs = (x: number) => (x < 10 ? `${x.toFixed(1)} s` : formatTime(x));
  function toggle() {
    if (mine && sessionPlayer.playing) return sessionPlayer.stop();
    // From the start again once it has ended.
    if (session) sessionPlayer.play(session, mine && sessionPlayer.position < session.length ? sessionPlayer.position : 0);
  }
  const reported = $derived(session?.reports ?? []);
  const clipNotes = $derived(session?.clipNotes ?? []);
</script>

<h2>Sessions</h2>
<p class="soft">
  Whether a whole mode sounds like a real place: how its calls fall in time, where they bunch up and where it goes quiet. Play a mode out with the app's own scheduler, or open a composition downloaded from the app's timeline.
</p>

<section class="card">
  <div class="bar">
    <label class="pick">
      <span class="small soft">Session</span>
      <select bind:value={choice} onchange={() => sessionPlayer.stop()}>
        <optgroup label="Play a mode out">
          {#each MODES as m (m.id)}<option value={`mode:${m.id}`}>{m.name}</option>{/each}
        </optgroup>
        {#if data.compositions.length}
          <optgroup label="From input/compositions">
            {#each data.compositions as c (c.name)}<option value={`file:${c.name}`}>{c.name}</option>{/each}
          </optgroup>
        {/if}
        {#if local}<optgroup label="Opened"><option value="local">{local.name}</option></optgroup>{/if}
      </select>
    </label>
    {#if mode}
      <label class="pick">
        <span class="small soft">Length</span>
        <select bind:value={minutes}>
          {#each [10, 30, 60] as m (m)}<option value={m}>{m} minutes</option>{/each}
        </select>
      </label>
      <span class="small">Run {seed} <button onclick={() => (seed += 1)}>Another run</button></span>
    {/if}
    <label class="pick file">
      <span class="small soft">Open a composition</span>
      <input type="file" accept=".bit,.json" onchange={open} />
    </label>
  </div>
  {#if mode}<p class="small soft">{mode.description} The mode's own settings; runs differ only in chance, as plays in the app do.</p>{/if}
  {#if problem}<p class="warn">{problem}</p>{/if}
</section>

{#if session && orchestra}
  <ul class="tiles">
    <li class="card"><b>{(session.calls.length / Math.max(1, session.length / 60)).toFixed(1)}</b><span class="small soft">calls a minute</span></li>
    <li class="card"><b>{percent(orchestra.sounding)}</b><span class="small soft">of the time a call sounds</span></li>
    <li class="card"><b>{percent(orchestra.overlapping)}</b><span class="small soft">two or more at once (at most {orchestra.mostAtOnce})</span></li>
    <li class="card">
      <b>{secs(orchestra.longestSilence.length)}</b><span class="small soft">longest without a call, from {formatTime(orchestra.longestSilence.start)}</span>
    </li>
  </ul>

  <section class="card">
    <div class="bar">
      <button class="tool primary" onclick={toggle}>{mine && sessionPlayer.playing ? 'Pause' : score ? 'Play' : 'Play the calls'}</button>
      <span class="time">{formatTime(mine ? sessionPlayer.position : 0)} of {formatTime(session.length)}</span>
      <span class="small soft">
        {#if mine && sessionPlayer.loading}
          Making the sounds…
        {:else if score}
          The whole session as it played in the app, beds and mix changes included. Click a recorded call to hear it alone, or anywhere else to play from there.
        {:else}
          Calls only, each at its group's level and place; beds and synthesised calls are left out{mode ? '' : ', as this composition was made before the app kept them'}. Click a call to hear it alone, or anywhere else to play from there.
        {/if}
      </span>
    </div>
    {#if score && score.soundVersion !== __SOUND_VERSION__}<p class="small soft">Birdie's sounds have changed since this was recorded, so some may differ.</p>{/if}
    {#if score?.skipped}<p class="small soft">{calls(score.skipped)} could not be loaded.</p>{/if}
    <SessionTimeline
      {session}
      whole={score !== null}
      lines={orchestra.lines}
      position={sessionPlayer.position}
      playing={mine && sessionPlayer.playing}
      onplay={(t) => sessionPlayer.play(session, t)}
      onclip={(f) => sessionPlayer.playClip(f)}
    />
    <p class="small soft">Blocks are calls, as long as they sound; grey bands are beds; dashed lines are notes from the app; a red outline is a clip reported in the app.</p>
  </section>

  <section class="card">
    <h3>Each voice</h3>
    <div class="scroll">
      <table class="small">
        <thead>
          <tr>
            <th scope="col">Voice</th><th scope="col">Calls</th><th scope="col">A minute</th><th scope="col">Shortest gap</th><th scope="col">Typical gap</th><th scope="col">Longest gap</th><th scope="col">Bouts</th><th scope="col">Typical bout</th><th scope="col">Longest bout</th>
          </tr>
        </thead>
        <tbody>
          {#each orchestra.lines as l (l.key)}
            <tr>
              <th scope="row">{l.label}</th>
              <td>{l.calls.length}</td>
              <td>{l.perMinute.toFixed(1)}</td>
              <td>{l.gaps ? secs(l.gaps.shortest) : '–'}</td>
              <td>{l.gaps ? secs(l.gaps.median) : '–'}</td>
              <td>{l.gaps ? secs(l.gaps.longest) : '–'}</td>
              <td>{l.bouts.count}</td>
              <td>{calls(l.bouts.median)}</td>
              <td>{calls(l.bouts.largest)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="small soft">Gaps run from one call's start to the next of the same voice. A bout is a run of calls each starting within 8 s of the last one ending.</p>
  </section>

  {#if session.notes.length || reported.length || clipNotes.length}
    <section class="card">
      {#if session.notes.length}
        <h3>Notes from the app</h3>
        <ol>
          {#each session.notes as n, i (i)}<li><button onclick={() => sessionPlayer.play(session, Math.max(0, n.time - 3))}>{formatTime(n.time)}{n.end === undefined ? '' : `–${formatTime(n.end)}`}</button> {n.text}{n.reported ? ' (reported)' : ''}</li>{/each}
        </ol>
      {/if}
      {#if clipNotes.length}
        <h3>Notes on clips</h3>
        <ul>
          {#each clipNotes as r, i (i)}
            <li>
              {#if r.file !== '(synthesised)'}<button onclick={() => sessionPlayer.playClip(r.file)}>Hear</button>{/if}
              {r.voice} clip {r.clip} “{r.note}”
            </li>
          {/each}
        </ul>
      {/if}
      {#if reported.length}
        <h3>Reported clips</h3>
        <ul>
          {#each reported as r, i (i)}
            <li>
              {#if r.file !== '(synthesised)'}<button onclick={() => sessionPlayer.playClip(r.file)}>Hear</button>{/if}
              {r.voice} clip {r.clip}{r.source ? `: ${r.source} at ${r.sourceStart} s` : ''}{r.note ? ` “${r.note}”` : ''}
            </li>
          {/each}
        </ul>
        <p class="small soft">To drop one, add its start time to the source's <code>exclude</code> list for <code>scripts/prepare_clips.py</code> and run it again (see <code>DEVELOPMENT.md</code>). The Clips page measures each clip's background.</p>
      {/if}
    </section>
  {/if}
{:else if measuring}
  <p class="soft">Loading the mode's clips…</p>
{:else if choice !== 'local' && !mode}
  <p class="warn">This file is not a composition from the app.</p>
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  select {
    font: inherit;
    color: inherit;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    min-height: 2rem;
  }

  .file input {
    font-size: 0.85rem;
  }

  .tool {
    min-height: 2rem;
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    text-decoration: none;
  }

  .tool.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }

  .time {
    font-variant-numeric: tabular-nums;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.6rem;
    list-style: none;
    margin: 0.6rem 0;
    padding: 0;
  }

  .tiles li {
    margin: 0;
    display: flex;
    flex-direction: column;
  }

  .tiles b {
    font-size: 1.6rem;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .scroll {
    overflow-x: auto;
  }

  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.2rem 0.5rem;
    text-align: right;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }

  th[scope='row'] {
    text-align: left;
  }

  li button {
    padding: 0 0.3rem 0 0;
  }
</style>
