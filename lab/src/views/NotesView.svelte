<script lang="ts">
  import Markdown from '../components/Markdown.svelte';
  import { lab } from '../lib/lab.svelte';
</script>

<article class="card">
  <Markdown source={lab.data!.notes} />
</article>
