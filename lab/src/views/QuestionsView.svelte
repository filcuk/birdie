<script lang="ts">
  import { untrack } from 'svelte';
  import Question from '../components/Question.svelte';
  import { answerOf, openQuestions, usable } from '../lib/collab';
  import { lab } from '../lib/lab.svelte';

  /** The agent's questions: the open ones first, then what was answered. */
  const data = $derived(lab.data!);
  const open = $derived(openQuestions(data));
  const answered = $derived(data.questions.filter((q) => usable(data, q) && answerOf(data, q)).sort((a, b) => b.round - a.round));
  // Answering one keeps it where it is until the page is opened again; new ones join.
  const kept = untrack(() => openQuestions(lab.data!).map((q) => q.id));
  const stay = $derived(data.questions.filter((q) => usable(data, q) && (kept.includes(q.id) || open.includes(q))).sort((a, b) => b.round - a.round));
  const before = $derived(answered.filter((q) => !stay.includes(q)));
</script>

<h2>Questions from the agent</h2>
<p class="soft">
  {open.length ? `${open.length} waiting for you.` : 'Nothing waiting for you.'}
  Each question asks for one thing to listen for, so the next round can act on it. Blind ones hide which version is which until you answer.
</p>

{#each stay as q (q.id)}
  <Question {q} />
{/each}

{#if before.length}
  <details>
    <summary>Answered ({before.length})</summary>
    {#each before as q (q.id)}
      <Question {q} />
    {/each}
  </details>
{/if}
