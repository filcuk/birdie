<script module lang="ts">
  /** Below this, a call stands too little above the noise around it. */
  export const NOISY_DB = 20;
  /** Clips shorter than this have no pause to measure the background in. */
  export const SHORTEST_SECONDS = 0.6;
</script>

<script lang="ts">
  import { GROUPS_BY_ID, VOICES_BY_ID } from '../../../src/data/catalogue';
  import { SOUNDS } from '../../../src/data/sounds';
  import { background, formatDb, formatTime } from '../lib/dsp';
  import { lab } from '../lib/lab.svelte';
  import { parseComposition } from '../lib/orchestra';
  import { clipBuffer, sessionPlayer } from '../lib/session.svelte';

  /**
   * Every recorded clip the app plays, measured for how far the call stands above the
   * background, with the clips reported from the app's timeline. Noisy ones are the first to
   * drop or replace.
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

  const rowsOf = (v: (typeof voices)[number]) => {
    const rows = v.files.map((file, i) => ({ file, n: i + 1, start: v.origin?.starts[i], m: measured[file], reported: reports.get(`${v.id}/${i + 1}`) ?? 0 }));
    return noisyFirst ? [...rows].sort((a, b) => (a.m?.gap ?? Infinity) - (b.m?.gap ?? Infinity)) : rows;
  };
  const noisy = (m?: Measured) => m !== undefined && m.length >= SHORTEST_SECONDS && m.gap < NOISY_DB;
  const flagged = $derived(voices.flatMap((v) => v.files.filter((f) => noisy(measured[f])).map((f) => ({ id: v.id, file: f }))));
</script>

<h2>Recorded clips</h2>
<p class="soft">
  Each clip the app plays, with how far its call stands above the noise around it: the level of its loud moments against its quietest tenth. Under {NOISY_DB} dB the background (wind, traffic, hiss) is
  close behind the call. Clips under {SHORTEST_SECONDS} s have no pause to measure, so their figure says little.
</p>

<section class="card">
  <div class="bar">
    <span class="small">{done < total ? `Measuring ${done} of ${total}…` : `${total} clips measured`}{failed ? `, ${failed} could not be loaded` : ''}.</span>
    {#if done >= total}
      <span class="small">
        {#if flagged.length}<span class="warn">▲ {flagged.length} noisy</span>: {[...new Set(flagged.map((f) => name(f.id)))].join(', ')}.{:else}None noisy.{/if}
      </span>
    {/if}
    <label class="small"><input type="checkbox" bind:checked={noisyFirst} /> Noisiest first</label>
  </div>
  <p class="small soft">
    {data.compositions.length ? `Reports are counted from the ${data.compositions.length === 1 ? 'composition' :`${data.compositions.length} compositions`} in input/compositions.` : 'Put compositions downloaded from the app in input/compositions to count their reports here.'}
    To drop a clip, add its start in the source to that source's <code>exclude</code> list for <code>scripts/prepare_clips.py</code> and run it again.
  </p>
</section>

{#each voices as v (v.id)}
  <section class="card">
    <h3>{name(v.id)}</h3>
    <p class="small soft">From {v.origin?.file ?? 'unknown'}</p>
    <div class="scroll">
      <table class="small">
        <thead>
          <tr><th scope="col">Clip</th><th scope="col">Hear</th><th scope="col">Length</th><th scope="col">Call</th><th scope="col">Background</th><th scope="col">Above it</th><th scope="col">Starts in source</th><th scope="col">Reported</th></tr>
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
                  {#if noisy(r.m)}<span class="warn">▲ {formatDb(r.m.gap)} noisy</span>{:else}{formatDb(r.m.gap)}{r.m.length < SHORTEST_SECONDS ? ' (short)' : ''}{/if}
                {/if}
              </td>
              <td>{r.start === undefined ? '' : `${r.start} s`}</td>
              <td>{r.reported ? `${r.reported}×` : ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{/each}

<style>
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
</style>
