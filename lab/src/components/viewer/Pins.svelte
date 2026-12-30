<script module lang="ts">
  import type { PlacedPin } from '../../lib/collab';

  /** A pin shown in the viewer, numbered as on the waveforms. */
  export interface ShownPin extends PlacedPin {
    n: number;
  }
</script>

<script lang="ts">
  import { newPinId } from '../../lib/collab';
  import { formatTime } from '../../lib/dsp';
  import { changePin } from '../../lib/lab.svelte';
  import { parseSource, sourceLabel } from '../../lib/model';
  import { href } from '../../lib/route';

  /**
   * Notes pinned to a moment, or the loop, of the sound being listened to: what the agent reads
   * as "at 0:12 in round 7, a click". Each one jumps back to its moment.
   */
  let {
    sound,
    round,
    pins,
    hidden,
    lanes,
    active,
    position,
    loop,
    onjump,
  }: {
    sound: string;
    /** The round new pins are kept with: the latest. */
    round: number;
    pins: ShownPin[];
    /** Pins on sources not in the stack. */
    hidden: PlacedPin[];
    lanes: { key: string; label: string; colour: string }[];
    active: string;
    position: number;
    loop: [number, number] | null;
    onjump: (pin: PlacedPin) => void;
  } = $props();

  let draft = $state<PlacedPin | null>(null);
  let area = $state<HTMLTextAreaElement>();

  const labelOf = (key: string) => lanes.find((l) => l.key === key)?.label ?? key;
  const colourOf = (key: string) => lanes.find((l) => l.key === key)?.colour;
  const when = (p: { at: number; end?: number }) => (p.end === undefined ? formatTime(p.at) : `${formatTime(p.at)} to ${formatTime(p.end)}`);

  function start() {
    draft = { id: newPinId(), sound, source: active, at: loop ? loop[0] : position, ...(loop && { end: loop[1] }), note: '', round };
    queueMicrotask(() => area?.focus());
  }

  function save() {
    if (!draft) return;
    const { round: n, ...pin } = draft;
    changePin(n, { ...pin, note: pin.note.trim() });
    draft = null;
  }

  function remove(p: PlacedPin) {
    const { round: n, ...pin } = p;
    changePin(n, { ...pin, note: '' });
  }

  const others = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const p of hidden) counts.set(p.source, (counts.get(p.source) ?? 0) + 1);
    return [...counts].flatMap(([source, count]) => {
      const s = parseSource(source);
      return s ? [{ source, count, label: sourceLabel(s), url: href({ page: 'view', id: sound, sources: [s] }) }] : [];
    });
  });
</script>

<div class="pins">
  <div class="bar">
    <h3 class="part">Pinned notes</h3>
    {#if !draft}
      <button class="tool" onclick={start}>{loop ? 'Pin a note to the loop' : `Pin a note at ${formatTime(position)}`}</button>
      <span class="small soft">On {labelOf(active)}, the one you are listening to.</span>
    {/if}
  </div>

  {#if draft}
    <div class="draft">
      <label>
        <span class="small">
          <i class="swatch" style:background={colourOf(draft.source)}></i>{labelOf(draft.source)}, {when(draft)}: what do you hear?
        </span>
        <textarea bind:this={area} bind:value={draft.note} onkeydown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && save()}></textarea>
      </label>
      <button class="tool primary" onclick={save} disabled={!draft.note.trim()}>Save</button>
      <button class="tool" onclick={() => (draft = null)}>Cancel</button>
    </div>
  {/if}

  {#if pins.length}
    <ol>
      {#each pins as p (p.id)}
        <li>
          <span class="n">{p.n}</span>
          <div>
            <button class="when" onclick={() => onjump(p)} title="Listen from here">
              <i class="swatch" style:background={colourOf(p.source)}></i>{labelOf(p.source)}, {when(p)}
            </button>
            <span class="small soft">· said in round {p.round}</span>
            <p>{p.note}</p>
            <button class="small" onclick={() => (draft = { ...p })}>Edit</button>
            <button class="small" onclick={() => remove(p)}>Remove</button>
          </div>
        </li>
      {/each}
    </ol>
  {:else if !draft}
    <p class="small soft">Nothing pinned to these yet. Click a sound to put the playhead on a moment, or drag across it to loop a stretch, then pin a note to it.</p>
  {/if}
  {#if others.length}
    <p class="small soft">
      Also pinned:
      {#each others as o, i (o.source)}{i ? ', ' : ''}<a href={o.url}>{o.count} on {o.label}</a>{/each}
    </p>
  {/if}
</div>

<style>
  .pins {
    display: grid;
    gap: 0.4rem;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  .part {
    font-size: 1rem;
    margin-top: 0.8rem;
  }

  .draft {
    display: grid;
    grid-template-columns: 1fr auto auto;
    gap: 0.4rem;
    align-items: end;
  }

  .draft label {
    display: grid;
    gap: 0.2rem;
  }

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }

  li {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
  }

  li p {
    margin: 0.1rem 0;
  }

  .n {
    min-width: 1.4rem;
    padding: 0 0.3rem;
    border-radius: 3px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.8rem;
    font-weight: 700;
    text-align: center;
  }

  .when {
    padding: 0;
    font-weight: 600;
  }

  li .small {
    padding: 0 0.6rem 0 0;
  }

  .tool {
    display: inline-block;
    min-height: 2rem;
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--card);
    text-decoration: none;
  }

  .tool.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }

  .tool:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
    margin-right: 0.35rem;
    vertical-align: -0.1rem;
  }
</style>
