<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { stateOf } from '../lib/model';

  const rows = $derived(Object.entries(lab.data!.sounds).map(([id, sound]) => ({ id, sound, state: stateOf(lab.data!, id) })));
</script>

<h2>All sounds</h2>
{#each rows as { id, sound, state } (id)}
  <section class="card head">
    <h3><a href={`#sound/${id}`}>{sound.group}: {sound.name}</a></h3>
    <span class={state.attention ? 'warn' : 'soft'}>{state.label}</span>
  </section>
{/each}
