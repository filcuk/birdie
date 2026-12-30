<script lang="ts">
  import { parseMarkdown, type Inline } from '../lib/markdown';

  let { source }: { source: string } = $props();

  const blocks = $derived(parseMarkdown(source));
</script>

{#snippet text(parts: Inline[])}
  {#each parts as part, i (i)}
    {#if part.kind === 'code'}<code>{part.text}</code>{:else if part.kind === 'bold'}<strong>{part.text}</strong>{:else}{part.text}{/if}
  {/each}
{/snippet}

{#each blocks as block, i (i)}
  {#if block.kind === 'heading'}
    {#if block.level === 1}<h2>{@render text(block.inline)}</h2>{:else if block.level === 2}<h3>{@render text(block.inline)}</h3>{:else}<h4>{@render text(block.inline)}</h4>{/if}
  {:else if block.kind === 'paragraph'}
    <p>{@render text(block.inline)}</p>
  {:else if block.kind === 'list'}
    {#if block.ordered}
      <ol>{#each block.items as item, j (j)}<li>{@render text(item)}</li>{/each}</ol>
    {:else}
      <ul>{#each block.items as item, j (j)}<li>{@render text(item)}</li>{/each}</ul>
    {/if}
  {:else}
    <pre><code>{block.text}</code></pre>
  {/if}
{/each}

<style>
  h3 {
    margin-top: 1.25rem;
  }

  li {
    margin: 0.25rem 0;
    max-width: 75ch;
  }

  code {
    font-size: 0.9em;
    background: var(--page);
    padding: 0 0.2em;
    border-radius: 3px;
  }

  pre {
    white-space: pre-wrap;
    background: var(--page);
    padding: 0.5rem;
    border-radius: 6px;
  }
</style>
