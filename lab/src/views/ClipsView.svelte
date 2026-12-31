<script module lang="ts">
  /** Below this, a call stands too little above the noise around it. */
  export const NOISY_DB = 20;
  /** Clips shorter than this have no pause to measure the background in. */
  export const SHORTEST_SECONDS = 0.6;
</script>

<script lang="ts">
  import { GROUPS_BY_ID, VOICES_BY_ID } from '../../../src/data/catalogue';
  import recordings from '../../../src/data/recordings.json';
  import { SOUNDS } from '../../../src/data/sounds';
  import { goneFrom, refsOf, sameClip, type ClipNote, type ClipRef, type Recordings } from '../lib/clip-notes';
  import { background, formatDb, formatTime } from '../lib/dsp';
  import { changeCandidateNote, changeClipNote, changeVerdict, lab } from '../lib/lab.svelte';
  import { needsYou, standing, type Candidate, type ClipVerdict, type Standing } from '../lib/verdicts';
  import { parseComposition } from '../lib/orchestra';
  import { clipBuffer, sessionPlayer } from '../lib/session.svelte';

  /**
   * Every recorded clip the app plays, measured for how far the call stands above the
   * background, to report or note, with the clips reported from the app's timeline. Noisy ones
   * are the first to drop or replace.
   */
  const data = $derived(lab.data!);
  const voices = SOUNDS.flatMap((s) => (s.type === 'call' && s.files.length ? [{ id: s.id, files: s.files, origin: s.origin }] : []));
  const name = (id: string) => {
    const v = VOICES_BY_ID.get(id);
    return v ? `${GROUPS_BY_ID.get(v.group)?.name ?? v.group}: ${v.name}` : id;
  };

  type Measured = { length: number; call: number; floor: number; gap: number };
  let measured = $state.raw<Record<string, Measured>>({});
  let done = $state(0);
  let failed = $state(0);
  const total = voices.reduce((n, v) => n + v.files.length, 0);
  let noisyFirst = $state(false);
  let onlySaid = $state(false);
  let onlyNoisy = $state(false);
  /** A group of the catalogue, or all of them. */
  let inGroup = $state('');

  $effect(() => {
    let stop = false;
    void (async () => {
      for (const v of voices) {
        for (const file of v.files) {
          if (stop) return;
          try {
            const buffer = await clipBuffer(file);
            if (buffer) measured = { ...measured, [file]: { length: buffer.duration, ...background(buffer.getChannelData(0), buffer.sampleRate) } };
          } catch {
            failed++;
          }
          done++;
        }
      }
    })();
    return () => (stop = true);
  });

  /** Reports by clip, from every composition put in input/compositions. */
  const reports = $derived.by(() => {
    const out = new Map<string, number>();
    for (const c of data.compositions) {
      const s = parseComposition(c.text);
      for (const r of s?.reports ?? []) out.set(`${r.voice}/${r.clip}`, (out.get(`${r.voice}/${r.clip}`) ?? 0) + 1);
    }
    return out;
  });

  const recorded = recordings as Recordings;
  const refs = Object.fromEntries(voices.map((v) => [v.id, refsOf(recorded[v.id])]));
  const notesOn = (voice: string) => data.clipNotes[voice] ?? [];
  const gone = $derived(Object.keys(data.clipNotes).flatMap((voice) => goneFrom(notesOn(voice), recorded[voice]).map((entry) => ({ voice, entry }))));
  const said = $derived(Object.values(data.clipNotes).flat());
  /** Notes being written, by clip: an emptied one stays open. */
  let writing = $state<Record<string, boolean>>({});

  function say(voice: string, clip: ClipRef, entry: ClipNote | undefined, part: { reported?: boolean; note?: string }) {
    changeClipNote({ voice, clip, reported: entry?.reported, note: entry?.note, ...part });
  }

  const rowsOf = (v: (typeof voices)[number]) => {
    const all = v.files.map((file, i) => ({ file, n: i + 1, ref: refs[v.id][i], entry: notesOn(v.id).find((e) => sameClip(e, refs[v.id][i])), start: v.origin?.starts[i], m: measured[file], reported: reports.get(`${v.id}/${i + 1}`) ?? 0 }));
    const rows = all.filter((r) => (!onlySaid || r.entry || writing[r.file]) && (!onlyNoisy || noisy(v.id, r.m)));
    return noisyFirst ? [...rows].sort((a, b) => (a.m?.gap ?? Infinity) - (b.m?.gap ?? Infinity)) : rows;
  };
  /** Bells, a train or a murmur sound all the time, so they have no quiet to stand above. */
  const ANIMALS = ['birds', 'frogs', 'insects'];
  const noisy = (id: string, m?: Measured) => ANIMALS.includes(VOICES_BY_ID.get(id)?.category ?? '') && m !== undefined && m.length >= SHORTEST_SECONDS && m.gap < NOISY_DB;
  const groupOf = (id: string) => VOICES_BY_ID.get(id)?.group ?? id;
  const appGroups = [...new Set(voices.map((v) => groupOf(v.id)))].map((id) => ({ id, name: GROUPS_BY_ID.get(id)?.name ?? id })).sort((a, b) => a.name.localeCompare(b.name));
  const shownVoices = $derived(voices.filter((v) => (!inGroup || groupOf(v.id) === inGroup) && rowsOf(v).length));

  /** Recordings proposed for the app, waiting for the listener: other sounds first, by group, then birds, the European ones first. */
  const isBird = (c: Candidate) => c.voice.startsWith('birds-');
  const near = (c: Candidate) => (!isBird(c) ? 0 : c.origin === 'Europe' ? 1 : 2);
  const candidates = $derived(Object.values(data.candidates ?? {}).sort((a, b) => near(a) - near(b) || a.origin.localeCompare(b.origin) || a.species.localeCompare(b.species)));
  const verdictOf = (voice: string) => data.verdicts?.[voice] ?? {};
  const bar = $derived(candidates.find((c) => c.bar !== null)?.bar);

  const FILTERS = [
    { id: 'todo', name: 'Needs you', of: needsYou },
    { id: 'kept', name: 'Kept', of: (s: Standing) => s === 'kept' },
    { id: 'rejected', name: 'Rejected', of: (s: Standing) => s === 'rejected' },
    { id: 'all', name: 'All', of: () => true },
  ] as const;
  type Filter = (typeof FILTERS)[number]['id'];
  const LABEL: Record<Standing, string> = { open: 'Needs a verdict', choose: 'Choose a version', kept: 'Kept', rejected: 'Rejected', empty: 'No clips' };
  const standingOf = (c: Candidate) => standing(c, verdictOf(c.voice));
  const passes = (c: Candidate, f: Filter) => FILTERS.find((x) => x.id === f)!.of(standingOf(c));
  const count = (f: Filter) => candidates.filter((c) => passes(c, f)).length;
  const waiting = $derived(count('todo'));

  let tab = $state<'proposed' | 'app'>(Object.keys(lab.data!.candidates ?? {}).length ? 'proposed' : 'app');
  let filter = $state<Filter>('todo');
  let origin = $state('');
  /** Decided or noted since the filter was set: they stay in view, so nothing vanishes under the pointer. */
  let touched = $state<Record<string, boolean>>({});
  const matching = $derived(candidates.filter((c) => passes(c, filter) || touched[c.voice]));
  const origins = $derived([...new Set(candidates.map((c) => c.origin))].map((o) => ({ name: o, n: matching.filter((c) => c.origin === o).length })));
  const shown = $derived(matching.filter((c) => !origin || c.origin === origin));
  function choose(f: Filter) {
    filter = f;
    touched = {};
    if (origin && !candidates.some((c) => c.origin === origin && passes(c, f))) origin = '';
  }

  /** Keeps the recording, with the same version for every clip not judged yet. */
  function keepAll(c: Candidate, v: 'keep' | 'clean') {
    touched[c.voice] = true;
    for (const clip of c.clips) if (!verdictOf(c.voice).clips?.[clip.file]) changeVerdict(c.voice, v, clip.file);
    if (verdictOf(c.voice).verdict !== 'keep') changeVerdict(c.voice, 'keep');
  }
  /** Pressing the verdict already given takes it back. */
  const toggle = <V extends ClipVerdict>(voice: string, current: V | undefined, v: V, clip?: string) => {
    touched[voice] = true;
    changeVerdict(voice, current === v ? null : v, clip);
  };

  const flagged = $derived(voices.flatMap((v) => v.files.filter((f) => noisy(v.id, measured[f])).map((f) => ({ id: v.id, file: f }))));
</script>

<div class="tabs" role="group" aria-label="Which clips">
  <button class="pick" aria-pressed={tab === 'proposed'} onclick={() => (tab = 'proposed')}>Proposed{waiting ? ` (${waiting} need you)` : ''}</button>
  <button class="pick" aria-pressed={tab === 'app'} onclick={() => (tab = 'app')}>In the app ({total})</button>
</div>

{#if tab === 'proposed'}
  <h2>Candidates</h2>
  <div class="bar filters">
    <span class="bar tight" role="group" aria-label="Show">
      {#each FILTERS as f (f.id)}
        <button class={['pick', f.id === 'todo' && waiting && 'due']} aria-pressed={filter === f.id} onclick={() => choose(f.id)}>{f.name} ({count(f.id)})</button>
      {/each}
    </span>
    <label class="small">Group
      <select bind:value={origin}>
        <option value="">All groups</option>
        {#each origins as o (o.name)}<option value={o.name} disabled={!o.n}>{o.name} ({o.n})</option>{/each}
      </select>
    </label>
  </div>
  <details class="small">
  <summary>How to judge</summary>
  <p class="soft">
    Recordings proposed for the app, cut the way its clips are. Nothing reaches the app until you keep it. Listen for what the description says, and for anything else in the clip, above all people
    talking; keep or reject each clip, then the whole recording.
  </p>
  {#if bar}
    <p class="soft">
      Birds: listen for a second species too. ▲ marks clips under the {bar} dB above background the app's bird clips need. Cleaned is the same clip with the background reduced by
      up to 25 dB: the noise is followed as it swells and fades (traffic, wind), and frequencies well outside the bird's band are turned down. Keep cleaned if it
      sounds better and still natural.
    </p>
  {/if}
  </details>
  {#if !shown.length}
    <p class="card">{filter === 'todo' ? 'Nothing here is waiting for you.' : 'None.'}</p>
  {/if}
  {#each shown as c (c.voice)}
    {const v = $derived(verdictOf(c.voice))}
    {const cleaned = $derived(c.clips.some((clip) => clip.cleaned))}
    {const state = $derived(standingOf(c))}
    <section class={['card', 'candidate', state]}>
      <div class="bar">
        <h3>{c.species} <span class="soft small">{c.origin}</span></h3>
        <span class={['badge', needsYou(state) && 'due']}>{LABEL[state]}</span>
        <span class="verdict" role="group" aria-label={`Verdict on ${c.species}`}>
          <button aria-pressed={v.verdict === 'keep'} onclick={() => toggle(c.voice, v.verdict, 'keep')}>Keep</button>
          <button aria-pressed={v.verdict === 'reject'} onclick={() => toggle(c.voice, v.verdict, 'reject')}>Reject</button>
        </span>
      </div>
      <p class="small">
        Recorded by {c.recordist}, {c.recorded}. <a href={c.url} target="_blank" rel="noopener">Source</a>, {c.licence}{#if c.shelfmark}, British Library {c.shelfmark}{/if}.
      </p>
      {#if c.listen}<p class="small"><strong>Listen for:</strong> {c.listen}</p>{/if}
      {#if c.cleanBand && (c.cleanBand[0] > 0 || c.cleanBand[1] < 24000)}<p class="small soft">Cleaned keeps {(c.cleanBand[0] / 1000).toFixed(1)} to {(c.cleanBand[1] / 1000).toFixed(1)} kHz.</p>{/if}
      {#if c.doubts}<p class="small warn">▲ {c.doubts}</p>{/if}
      {#if state === 'choose'}
        <p class="small due-text">You kept this recording. Which version should the app play? Choose for all clips here, or clip by clip below.</p>
      {/if}
      {#if cleaned && needsYou(state)}
        <p class="bar tight">
          <button class="pick" onclick={() => keepAll(c, 'clean')}>Keep all cleaned</button>
          <button class="pick" onclick={() => keepAll(c, 'keep')}>Keep all as recorded</button>
        </p>
      {/if}
      <details open={needsYou(state) || touched[c.voice]}>
      <summary class="small">{c.clips.length} {c.clips.length === 1 ? 'clip' : 'clips'} and your note</summary>
      {#if c.clips.length}
        <div class="scroll">
          <table class="small">
            <thead>
              <tr><th scope="col">Clip</th><th scope="col">Hear</th>{#if cleaned}<th scope="col">Cleaned</th>{/if}<th scope="col">Length</th><th scope="col">Above background</th><th scope="col">Starts in source</th><th scope="col">Verdict</th></tr>
            </thead>
            <tbody>
              {#each c.clips as clip, i (clip.file)}
                {const said = $derived(v.clips?.[clip.file])}
                <tr class={[said, c.bar !== null && clip.clear < c.bar && 'quiet']}>
                  <th scope="row">{i + 1}</th>
                  <td><button onclick={() => sessionPlayer.playClip(`candidates/${clip.file}`)} aria-label={`Hear clip ${i + 1} of ${c.species}`}>Hear</button></td>
                  {#if cleaned}<td><button onclick={() => sessionPlayer.playClip(`candidates/${clip.cleaned}`)} aria-label={`Hear clip ${i + 1} of ${c.species}, cleaned`}>Cleaned</button></td>{/if}
                  <td>{formatTime(clip.length, 2)}</td>
                  <td>{#if c.bar !== null && clip.clear < c.bar}<span class="warn">▲ {clip.clear} dB</span>{:else}{clip.clear} dB{/if} {#if cleaned}<span class="soft">({clip.cleanClear} cleaned)</span>{/if}</td>
                  <td>{clip.start} s</td>
                  <td class="verdict">
                    <button aria-pressed={said === 'keep'} aria-label={`Keep clip ${i + 1}`} onclick={() => toggle(c.voice, said, 'keep', clip.file)}>Keep</button>
                    {#if cleaned}<button aria-pressed={said === 'clean'} aria-label={`Keep clip ${i + 1} cleaned`} onclick={() => toggle(c.voice, said, 'clean', clip.file)}>Keep cleaned</button>{/if}
                    <button aria-pressed={said === 'reject'} aria-label={`Reject clip ${i + 1}`} onclick={() => toggle(c.voice, said, 'reject', clip.file)}>Reject</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="small warn">No clip found.</p>
      {/if}
      <label class="small note">
        Note
        <textarea value={v.note ?? ''} oninput={(e) => { touched[c.voice] = true; changeCandidateNote(c.voice, e.currentTarget.value); }} placeholder="What you heard: another bird, someone talking, not like the description…"></textarea>
      </label>
      </details>
    </section>
  {/each}
{:else}

<h2>Recorded clips</h2>
<p class="soft">
  Each clip the app plays, with how far its call stands above the noise around it: the level of its loud moments against its quietest tenth. Under {NOISY_DB} dB the background (wind, traffic, hiss) is
  close behind the call. Sounds that are not animals go on all the time, so they are not marked. Clips under {SHORTEST_SECONDS} s have no pause to measure, so their figure says little.
</p>

<section class="card">
  <div class="bar">
    <span class="small">{done < total ? `Measuring ${done} of ${total}…` : `${total} clips measured`}{failed ? `, ${failed} could not be loaded` : ''}.</span>
    {#if done >= total}
      <span class="small">
        {#if flagged.length}<span class="warn">▲ {flagged.length} noisy</span>: {[...new Set(flagged.map((f) => name(f.id)))].join(', ')}.{:else}None noisy.{/if}
      </span>
    {/if}
    <label class="small">Group
      <select bind:value={inGroup}>
        <option value="">All groups</option>
        {#each appGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
      </select>
    </label>
    <label class="small"><input type="checkbox" bind:checked={onlyNoisy} /> Only noisy ({flagged.length})</label>
    <label class="small"><input type="checkbox" bind:checked={noisyFirst} /> Noisiest first</label>
    <label class="small"><input type="checkbox" bind:checked={onlySaid} /> Only reported or noted ({said.length})</label>
  </div>
  <p class="small soft">
    Report marks a clip as something wrong; a note alone does not. Both are saved with the rest of your feedback.
    {data.compositions.length ? `Reports in the app are counted from the ${data.compositions.length === 1 ? 'composition' :`${data.compositions.length} compositions`} in input/compositions.` : 'Put compositions downloaded from the app in input/compositions to count their reports here.'}
    To drop a clip, add its start in the source to that source's <code>exclude</code> list for <code>scripts/prepare_clips.py</code> and run it again.
  </p>
</section>

{#if gone.length}
  <section class="card">
    <h3>On clips no longer in the app</h3>
    <ul class="small">
      {#each gone as { voice, entry } (`${entry.source}/${entry.start}/${entry.nth}/${entry.signature}`)}
        <li>
          {name(voice)}, {entry.signature ? `clip ${/(\d+)\.ogg$/.exec(entry.file)?.[1]} of an earlier arrangement` : `${entry.start} s into ${entry.source}`}:
          {[entry.reported && 'reported', entry.note].filter(Boolean).join(', ')}
          <button onclick={() => changeClipNote({ voice, clip: entry })}>Remove</button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if !shownVoices.length}<p class="card">{done < total ? 'None measured so far.' : 'None.'}</p>{/if}
{#each shownVoices as v (v.id)}
  <section class="card">
    <h3>{name(v.id)}</h3>
    <p class="small soft">From {v.origin ? [...new Set(v.origin.files ?? [v.origin.file])].join(', ') : 'unknown'}</p>
    <div class="scroll">
      <table class="small">
        <thead>
          <tr><th scope="col">Clip</th><th scope="col">Hear</th><th scope="col">Length</th><th scope="col">Call</th><th scope="col">Background</th><th scope="col">Above it</th><th scope="col">Starts in source</th><th scope="col">Reported in the app</th><th scope="col">Yours</th></tr>
        </thead>
        <tbody>
          {#each rowsOf(v) as r (r.file)}
            <tr>
              <th scope="row">{r.n}</th>
              <td><button onclick={() => sessionPlayer.playClip(r.file)} aria-label={`Hear clip ${r.n}`}>Hear</button></td>
              <td>{r.m ? formatTime(r.m.length, 2) : '…'}</td>
              <td>{r.m ? formatDb(r.m.call) : ''}</td>
              <td>{r.m ? formatDb(r.m.floor) : ''}</td>
              <td>
                {#if r.m}
                  {#if noisy(v.id, r.m)}<span class="warn">▲ {formatDb(r.m.gap)} noisy</span>{:else}{formatDb(r.m.gap)}{r.m.length < SHORTEST_SECONDS ? ' (short)' : ''}{/if}
                {/if}
              </td>
              <td>{r.start === undefined ? '' : `${r.start} s`}</td>
              <td>{r.reported ? `${r.reported}×` : ''}</td>
              <td class="verdict">
                <button aria-pressed={Boolean(r.entry?.reported)} aria-label={`Report clip ${r.n} of ${name(v.id)}`} onclick={() => say(v.id, r.ref, r.entry, { reported: !r.entry?.reported })}>
                  {r.entry?.reported ? 'Reported' : 'Report'}
                </button>
                {#if !r.entry?.note && !writing[r.file]}
                  <button aria-label={`Add a note on clip ${r.n} of ${name(v.id)}`} onclick={() => (writing[r.file] = true)}>Note</button>
                {/if}
              </td>
            </tr>
            {#if r.entry?.note || writing[r.file]}
              <tr>
                <td colspan="9" class="said">
                  <textarea
                    aria-label={`Note on clip ${r.n} of ${name(v.id)}`}
                    value={r.entry?.note ?? ''}
                    placeholder="What you heard: noise, another bird, cut too early…"
                    {@attach (el) => { if (writing[r.file]) el.focus(); }}
                    onfocus={() => (writing[r.file] = true)}
                    onblur={() => (writing[r.file] = false)}
                    oninput={(e) => say(v.id, r.ref, r.entry, { note: e.currentTarget.value })}
                  ></textarea>
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{/each}
{/if}

<style>
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin: 1rem 0;
  }

  .tight {
    gap: 0.4rem;
  }

  .filters {
    margin: 0.6rem 0;
  }

  .pick {
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--card);
    text-decoration: none;
  }

  .pick.due {
    border-color: var(--warn);
  }

  .pick[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  select {
    font: inherit;
    color: inherit;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.2rem 0.4rem;
  }

  .badge {
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 0.8rem;
    color: var(--soft);
  }

  .badge.due {
    border-color: var(--warn);
    color: var(--warn);
    font-weight: 600;
  }

  .due-text {
    color: var(--warn);
  }

  .candidate.open,
  .candidate.choose {
    border-left: 4px solid var(--warn);
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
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
    padding: 0.15rem 0.6rem;
    text-align: right;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }

  th[scope='row'] {
    text-align: center;
  }

  td button {
    padding: 0;
  }

  .said textarea {
    min-height: 3rem;
  }

  .candidate.kept {
    border-left: 4px solid var(--accent);
  }

  .candidate.rejected {
    opacity: 0.7;
  }

  .verdict {
    display: inline-flex;
    gap: 0.3rem;
  }

  .verdict button[aria-pressed='true'] {
    font-weight: 600;
    outline: 2px solid currentColor;
  }

  tr.reject {
    opacity: 0.55;
  }

  .note {
    display: grid;
    gap: 0.2rem;
  }

  .note textarea {
    min-height: 3rem;
  }
</style>
