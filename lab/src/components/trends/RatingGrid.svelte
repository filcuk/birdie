<script lang="ts">
  import { hasAudio, RATINGS, type LabData } from '../../lib/model';
  import { href } from '../../lib/route';
  import { colours } from '../../lib/theme.svelte';
  import { grid, snippet, type Moment } from '../../lib/trends';

  /**
   * Every sound by round: the colour and digit are the listener's rating, ✓ a finished mark, …
   * something said without a rating, and the corner mark a new version. Each cell opens that
   * version in the viewer; hovering or focusing one tells the rest.
   */
  let { data }: { data: LabData } = $props();

  const rows = $derived(grid(data));
  const rounds = $derived(data.rounds.map((r) => r.n));
  const c = $derived(colours());

  let box: HTMLDivElement;
  let tip = $state<{ x: number; y: number; flip: boolean; lines: string[] } | null>(null);

  function glyph(m: Moment) {
    const r = m.said?.rating;
    return `${r ?? ''}${m.said?.done ? '✓' : ''}` || (m.said ? '…' : '');
  }

  function describe(name: string, m: Moment): string[] {
    const lines = [`${name}, round ${m.n}`, m.changed ? (m.n === 0 ? 'First version' : 'New version this round') : `Version from round ${m.version}`];
    const said = m.said;
    if (said?.rating) lines.push(`You: ${said.rating} ${RATINGS[said.rating]}${said.done ? ', finished' : ''}`);
    else if (said?.done) lines.push('You: finished');
    if (said?.note) lines.push(`“${snippet(said.note)}”`);
    if (m.changed && m.self) lines.push(`Agent: ${m.self.rating} ${RATINGS[m.self.rating] ?? ''}`);
    if (m.changed && m.score) lines.push(`Judge's margin ${m.score.margin.toFixed(2)}`);
    if (m.changed && m.failed.length) lines.push(`Checks off: ${m.failed.join(', ')}`);
    return lines;
  }

  function show(e: Event, name: string, m: Moment) {
    const cell = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const outer = box.getBoundingClientRect();
    const x = cell.left - outer.left + box.scrollLeft + cell.width / 2;
    tip = { x, y: cell.bottom - outer.top + 4, flip: x > box.clientWidth - 220, lines: describe(name, m) };
  }

  const link = (id: string, m: Moment) => (m.version !== undefined && hasAudio(data, m.version, id) ? href({ page: 'view', id, sources: [{ round: m.version }] }) : `#round/${m.n}`);

  const groups = $derived.by(() => {
    const out: { group: string; rows: typeof rows }[] = [];
    for (const row of rows) {
      const group = row.state.kind === 'retired' ? 'Retired' : row.group;
      if (out.at(-1)?.group !== group) out.push({ group, rows: [] });
      out.at(-1)!.rows.push(row);
    }
    return out;
  });
</script>

<ul class="legend small" aria-label="Key">
  {#each [1, 2, 3, 4, 5] as r (r)}
    <li><span class="key" style:background={c.ratings[r - 1]} style:color={c.ratingInk[r - 1]}>{r}</span>{RATINGS[r]}</li>
  {/each}
  <li><span class="key plain">✓</span>Finished</li>
  <li><span class="key plain">…</span>Said, no rating</li>
  <li><span class="key plain new"></span>New version</li>
</ul>

<div class="scroll" bind:this={box}>
  <table>
    <thead>
      <tr>
        <th scope="col" class="name">Sound</th>
        {#each rounds as n (n)}<th scope="col"><a href={`#round/${n}`}>{n === 0 ? 'Start' : n}</a></th>{/each}
      </tr>
    </thead>
    {#each groups as g (g.group)}
      <tbody>
        <tr><th scope="rowgroup" colspan={rounds.length + 1} class="group">{g.group}</th></tr>
        {#each g.rows as row (row.id)}
          <tr>
            <th scope="row" class="name">
              <a href={`#sound/${row.id}`}>{row.name}</a>
              <span class={['small', row.state.attention ? 'warn' : 'soft']}>{row.state.kind === 'retired' ? '' : row.state.label}</span>
            </th>
            {#each row.moments as m (m.n)}
              <td>
                {#if m.version !== undefined}
                  {@render cell(row.name, row.id, m)}
                {/if}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    {/each}
  </table>
  {#if tip}
    <div class={['tip', { flip: tip.flip }]} style:left={`${tip.x}px`} style:top={`${tip.y}px`} role="tooltip">
      {#each tip.lines as line, i (i)}<div class={{ soft: i === 1 }}>{#if i === 0}<b>{line}</b>{:else}{line}{/if}</div>{/each}
    </div>
  {/if}
</div>

{#snippet cell(name: string, id: string, m: Moment)}
  <a
    class={['cell', { new: m.changed, rated: m.said?.rating }]}
    href={link(id, m)}
    style:background={m.said?.rating ? c.ratings[m.said.rating - 1] : undefined}
    style:color={m.said?.rating ? c.ratingInk[m.said.rating - 1] : undefined}
    aria-label={describe(name, m).join('. ')}
    onpointerenter={(e) => show(e, name, m)}
    onpointerleave={() => (tip = null)}
    onfocus={(e) => show(e, name, m)}
    onblur={() => (tip = null)}>{glyph(m)}</a
  >
{/snippet}

<style>
  .scroll {
    position: relative;
    overflow-x: auto;
  }

  table {
    border-collapse: separate;
    border-spacing: 2px;
    font-variant-numeric: tabular-nums;
  }

  th {
    font-weight: 600;
    font-size: 0.8rem;
    text-align: center;
  }

  thead a {
    color: var(--soft);
  }

  .name {
    text-align: left;
    padding-right: 0.75rem;
    min-width: 11rem;
    font-weight: normal;
    font-size: 0.9rem;
  }

  .name span {
    display: block;
    line-height: 1.2;
  }

  .group {
    text-align: left;
    padding-top: 0.6rem;
    color: var(--soft);
  }

  td {
    padding: 0;
  }

  .cell {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--text);
    font-weight: 700;
    font-size: 0.9rem;
    text-decoration: none;
  }

  .cell.rated {
    border-color: transparent;
  }

  .new::before,
  .key.new::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    border-style: solid;
    border-width: 7px 7px 0 0;
    border-color: var(--text) transparent transparent transparent;
    border-top-left-radius: 3px;
  }

  .cell:hover {
    outline: 2px solid var(--text);
    outline-offset: 1px;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1rem;
    list-style: none;
    margin: 0.4rem 0;
    padding: 0;
  }

  .key {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.3rem;
    height: 1.3rem;
    margin-right: 0.35rem;
    border-radius: 3px;
    font-weight: 700;
    vertical-align: middle;
  }

  .key.plain {
    border: 1px solid var(--line);
    background: var(--card);
  }

  .tip {
    position: absolute;
    z-index: 2;
    transform: translateX(-1rem);
    max-width: 22rem;
    padding: 0.3rem 0.5rem;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.8rem;
    line-height: 1.4;
    pointer-events: none;
  }

  .tip.flip {
    transform: translateX(calc(-100% + 1rem));
  }
</style>
